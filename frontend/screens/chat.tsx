// screens/chat.tsx
// RN + TS. 수동확정/취소/시스템메시지/판매상태 동기화 + 이미지 전송/정규화/프리뷰 반영.

import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker, {
  AndroidNativeProps,
  DateTimePickerAndroid,
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SERVER = 'http://localhost:5000';
const WS = 'ws://localhost:5000/ws';
const UPLOAD_ENDPOINT = `${SERVER}/upload`;
const ACCENT = '#2ede6e';
const DANGER = '#ff3b30';
const INPUT_HEIGHT = 44;
const STEP_MINUTES = 5;

type RouteParams = {
  productId: number;
  sellerId: string;
  meId: string;
  title?: string;
  image?: string;
  price?: number;
  roomId?: number;
};
type Msg = {
  id: number;
  room_id: number;
  sender_id: string;
  content: string;
  is_read: 0 | 1;
  created_at: string;
  clientId?: string;
  pending?: boolean;
  image_url?: string;
};
type TradeInfo = { place: string; time: string };
type WsPayload =
  | { type: 'message'; message: Msg }
  | { type: 'trade_proposed'; userId: string; info: TradeInfo }
  | { type: 'trade_confirmed'; info?: TradeInfo }
  | { type: 'trade_cancelled' }
  | any;

type UploadFilePart = { uri: string; name: string; type: string };
type Attempt =
  | { kind: 'file'; file: UploadFilePart }
  | { kind: 'reencode'; max: number; quality: number };

export default function ChatScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const params = route.params as RouteParams;

  const insets = useSafeAreaInsets();
  const [roomId, setRoomId] = useState<number | undefined>(params?.roomId);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const [kbVisible, setKbVisible] = useState(false);
  const KB_BUMP = Platform.OS === 'ios' ? 18 : 34;

  const [tradeModal, setTradeModal] = useState(false);
  const [tradePlace, setTradePlace] = useState('');
  const [tradeDate, setTradeDate] = useState<Date>(() =>
    roundToStep(new Date(Date.now() + 10 * 60_000)),
  );
  const [myTrade, setMyTrade] = useState<TradeInfo | null>(null);
  const [peerTrade, setPeerTrade] = useState<TradeInfo | null>(null);
  const [tradeConfirmed, setTradeConfirmed] = useState(false);

  const [iosPickerMode, setIosPickerMode] = useState<'date' | 'time' | null>(null);
  const [timeKbOpen, setTimeKbOpen] = useState(false);
  const [timeH, setTimeH] = useState('00');
  const [timeM, setTimeM] = useState('00');

  const isBuyer = useMemo(
    () => params.meId !== params.sellerId,
    [params.meId, params.sellerId],
  );

  useEffect(() => {
    const s = Keyboard.addListener('keyboardDidShow', () => setKbVisible(true));
    const h = Keyboard.addListener('keyboardDidHide', () => setKbVisible(false));
    return () => {
      s.remove();
      h.remove();
    };
  }, []);

  const headerTitle = useMemo(() => params?.title ?? '채팅', [params?.title]);

  // ---- 로컬 판매완료/판매중 플래그
  const addSoldProduct = async (pid: number) => {
    try {
      const key = '@soldProducts';
      const raw = await AsyncStorage.getItem(key);
      let arr: number[] = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
      if (!arr.includes(pid)) {
        arr.push(pid);
        await AsyncStorage.setItem(key, JSON.stringify(arr));
      }
    } catch {}
  };
  const removeSoldProduct = async (pid: number) => {
    try {
      const key = '@soldProducts';
      const raw = await AsyncStorage.getItem(key);
      let arr: number[] = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) {
        await AsyncStorage.removeItem(key);
        return;
      }
      const next = arr.filter((n) => Number(n) !== Number(pid));
      await AsyncStorage.setItem(key, JSON.stringify(next));
    } catch {}
  };

  // ---- 헤더(거래 취소)
  const canCancel = !!myTrade || !!peerTrade || !!tradeConfirmed;
  const handleCancelTrade = useCallback(() => {
    if (!canCancel) {
      Alert.alert('알림', '취소할 거래가 없습니다.');
      return;
    }
    Alert.alert('거래 취소', '정말 거래를 취소하시겠습니까?', [
      { text: '아니오' },
      {
        text: '취소',
        style: 'destructive',
        onPress: async () => {
          try {
            if (roomId) {
              wsRef.current?.send(
                JSON.stringify({
                  type: 'trade_cancel',
                  roomId,
                  senderId: params.meId,
                }),
              );
            }
          } catch {}
          // 로컬 즉시 반영(브로드캐스트 도착 전 사용자 체감 개선)
          setMyTrade(null);
          setPeerTrade(null);
          setTradeConfirmed(false);
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now(),
              room_id: roomId || 0,
              sender_id: 'SYSTEM',
              content: '거래가 취소되었습니다.',
              is_read: 1,
              created_at: new Date().toISOString(),
            } as Msg,
          ]);
          if (params?.productId) await removeSoldProduct(Number(params.productId));
        },
      },
    ]);
  }, [canCancel, roomId, params.meId, params.productId]);

  useLayoutEffect(() => {
    nav.setOptions?.({
      title: headerTitle,
      headerBackTitleVisible: false,
      headerRight: () => (
        <TouchableOpacity
          onPress={handleCancelTrade}
          disabled={!canCancel}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={[styles.cancelBtn, !canCancel && styles.cancelBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel="거래 취소"
        >
          <Text style={styles.cancelBtnText}>거래 취소</Text>
        </TouchableOpacity>
      ),
    });
  }, [nav, headerTitle, handleCancelTrade, canCancel]);

  // ---- 방/기록/WS 연결
  useEffect(() => {
    let alive = true;
    (async () => {
      const ensureRoom = async (): Promise<number | undefined> => {
        if (roomId) return roomId;
        try {
          const res = await axios.post(`${SERVER}/chat/room`, {
            productId: String(params.productId),
            buyerId: params.meId,
          });
          const rid =
            res?.data?.room?.id ??
            res?.data?.room?.room_id ??
            res?.data?.roomId;
          if (rid) {
            setRoomId(rid as number);
            return rid as number;
          }
        } catch {
          try {
            const r = await axios.get(`${SERVER}/chat/roomOfProduct`, {
              params: { productId: String(params.productId) },
            });
            const rid = r?.data?.room?.room_id ?? r?.data?.room?.id;
            if (rid) {
              setRoomId(rid as number);
              return rid as number;
            }
          } catch {}
        }
        Alert.alert('오류', '채팅방을 확인할 수 없습니다.');
        return undefined;
      };

      const rid = await ensureRoom();
      if (!rid || !alive) return;

      try {
        const hist = await axios.get(`${SERVER}/chat/messages/${rid}`);
        const list: Msg[] = hist.data?.messages || [];
        if (!alive) return;

        setMessages(
          list.map((m) => {
            const img = m.image_url ? normalizeImageUrl(m.image_url) : '';
            const content = /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(
              m.content || '',
            )
              ? normalizeImageUrl(m.content)
              : m.content || '';
            return { ...m, image_url: img || undefined, content };
          }),
        );

        // ✅ 마지막 SYSTEM 메시지 기준으로 현재 상태 복원 (확정/취소)
        const systems = list.filter(
          (m) => (m.sender_id || '').toUpperCase() === 'SYSTEM',
        );
        const lastSys = systems[systems.length - 1];
        if (lastSys) {
          const txt = String(lastSys.content || '');
          if (/취소/.test(txt)) {
            setTradeConfirmed(false);
            setMyTrade(null);
            setPeerTrade(null);
          } else if (/거래\s*확정/.test(txt) || txt === '거래가 체결되었습니다.') {
            setTradeConfirmed(true);
          }
        }
      } catch {}

      const ws = new WebSocket(
        `${WS}?roomId=${rid}&userId=${encodeURIComponent(params.meId)}`,
      );
      wsRef.current = ws;

      ws.onmessage = async (e) => {
        try {
          const payload: WsPayload = JSON.parse(e.data);
          if (payload?.type === 'message' && (payload as any).message) {
            const incoming = (payload as any).message as Msg;

            // ✅ 수신 시에도 URL 정규화 (서버가 상대경로나 파일명만 보낼 때 대비)
            if (incoming.image_url)
              incoming.image_url = normalizeImageUrl(incoming.image_url);
            if (/\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(incoming.content || ''))
              incoming.content = normalizeImageUrl(incoming.content);

            setMessages((prev) => {
              if (incoming.clientId) {
                const idx = prev.findIndex((m) => m.clientId === incoming.clientId);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = { ...prev[idx], ...incoming, pending: false };
                  return next;
                }
              }
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, { ...incoming, pending: false }];
            });
            return;
          }
          if (payload?.type === 'trade_proposed') {
            const info = (payload as any).info as TradeInfo;
            const userId = String((payload as any).userId || '');
            if (userId === params.meId) setMyTrade(info);
            else setPeerTrade(info);
            return;
          }
          if (payload?.type === 'trade_confirmed') {
            setTradeConfirmed(true);
            if (params?.productId) addSoldProduct(Number(params.productId));
            const ti = (payload as any).info as TradeInfo | undefined;
            const detailed =
              ti?.place && ti?.time
                ? `📌 거래 확정: ${ti.place}, ${ti.time}`
                : '거래가 체결되었습니다.';
            setMessages((prev) => {
              const exists = prev.some(
                (m) =>
                  (m.sender_id || '').toUpperCase() === 'SYSTEM' &&
                  (m.content === detailed ||
                    /거래\s*확정/.test(String(m.content)) ||
                    m.content === '거래가 체결되었습니다.'),
              );
              if (exists) return prev;
              return [
                ...prev,
                {
                  id: Date.now(),
                  room_id: rid,
                  sender_id: 'SYSTEM',
                  content: detailed,
                  is_read: 1,
                  created_at: new Date().toISOString(),
                } as Msg,
              ];
            });
            return;
          }
          if (payload?.type === 'trade_cancelled') {
            setMyTrade(null);
            setPeerTrade(null);
            setTradeConfirmed(false);
            setMessages((prev) => {
              const exists = prev.some(
                (m) =>
                  (m.sender_id || '').toUpperCase() === 'SYSTEM' &&
                  /거래가\s*취소되었습니다\.?/.test(String(m.content || '')),
              );
              if (exists) return prev;
              return [
                ...prev,
                {
                  id: Date.now(),
                  room_id: rid,
                  sender_id: 'SYSTEM',
                  content: '거래가 취소되었습니다.',
                  is_read: 1,
                  created_at: new Date().toISOString(),
                } as Msg,
              ];
            });
            if (params?.productId) await removeSoldProduct(Number(params.productId));
            return;
          }
        } catch {}
      };
    })();

    return () => {
      try {
        wsRef.current?.close();
      } catch {}
    };
  }, []);

  // ---- 유틸
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtDate = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtDateTime = (d: Date) => `${fmtDate(d)} ${fmtTime(d)}`;
  function roundToStep(date: Date, step = STEP_MINUTES) {
    const d = new Date(date);
    const mins = d.getMinutes();
    const rounded = Math.round(mins / step) * step;
    d.setSeconds(0, 0);
    d.setMinutes(Math.min(55, rounded));
    return d;
  }
  function mergePicked(base: Date, picked: Date, mode: 'date' | 'time') {
    if (mode === 'date')
      return new Date(
        picked.getFullYear(),
        picked.getMonth(),
        picked.getDate(),
        base.getHours(),
        base.getMinutes(),
        0,
        0,
      );
    return new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      picked.getHours(),
      picked.getMinutes(),
      0,
      0,
    );
  }
  function openAndroidTimeKeyboard() {
    const d = new Date(tradeDate);
    setTimeH(pad(d.getHours()));
    setTimeM(pad(d.getMinutes()));
    setTimeKbOpen(true);
  }
  const openAndroidPicker = (mode: AndroidNativeProps['mode']) => {
    if (mode === 'time') return openAndroidTimeKeyboard();
    DateTimePickerAndroid.open({
      value: tradeDate,
      mode,
      is24Hour: true,
      onChange: (event: DateTimePickerEvent, selected?: Date) => {
        if (event.type !== 'set' || !selected) return;
        setTradeDate(mergePicked(tradeDate, selected, 'date'));
      },
    });
  };

  // ---- 제안/확정/메시지
  const sendTradeProposal = () => {
    const place = tradePlace.trim();
    if (!roomId || !place)
      return Alert.alert('입력 확인', '장소와 시간을 모두 입력하세요.');
    const info: TradeInfo = { place, time: fmtDateTime(tradeDate) };
    wsRef.current?.send(
      JSON.stringify({ type: 'trade_propose', roomId, senderId: params.meId, info }),
    );
    setMyTrade(info);
    setTradeModal(false);
    setTradePlace('');
  };

  // 수동 확정: 양쪽 일정이 있을 때만, 내 raw로 확정 요청
  const handleConfirm = () => {
    if (!roomId) return;
    if (!myTrade) return Alert.alert('일정 필요', '먼저 거래 일정을 선택해 주세요.');
    if (!peerTrade) return Alert.alert('상대 일정 필요', '상대방이 올린 일정이 없습니다.');
    wsRef.current?.send(
      JSON.stringify({
        type: 'trade_accept',
        roomId,
        senderId: params.meId,
        info: myTrade,
      }),
    );
  };

  const send = () => {
    const content = text.trim();
    if (!content || !roomId) return;
    const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: Msg = {
      id: Date.now(),
      room_id: roomId,
      sender_id: params.meId,
      content,
      is_read: 0,
      created_at: new Date().toISOString(),
      clientId,
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText('');
    try {
      wsRef.current?.send(
        JSON.stringify({
          type: 'message',
          roomId,
          senderId: params.meId,
          content,
          clientId,
        }),
      );
    } catch {
      Alert.alert('전송 실패', '네트워크 상태를 확인해주세요.');
    }
  };

  // ---- 이미지 업로드
  const reencodeToJPEG = async (
    srcUri: string,
    opts: { max: number; quality: number; asset?: ImagePicker.ImagePickerAsset },
  ): Promise<UploadFilePart> => {
    const { max, quality, asset } = opts;
    const actions: ImageManipulator.Action[] = [];
    if (asset?.width && asset?.height) {
      const w = asset.width,
        h = asset.height;
      if (Math.max(w, h) > max) {
        if (w >= h) actions.push({ resize: { width: max } });
        else actions.push({ resize: { height: max } });
      }
    } else {
      actions.push({ resize: { width: max } });
    }
    const out = await ImageManipulator.manipulateAsync(srcUri, actions, {
      compress: quality,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    return {
      uri: out.uri,
      name: `photo_${Date.now()}.jpg`,
      type: 'image/jpeg',
    };
  };

  const uploadImage = async (asset: ImagePicker.ImagePickerAsset): Promise<string> => {
    if (!asset?.uri) throw new Error('이미지 경로가 없습니다.');
    const first: UploadFilePart = await reencodeToJPEG(asset.uri, {
      max: 1600,
      quality: 0.82,
      asset,
    });
    const attempts: Attempt[] = [
      { kind: 'file', file: first },
      { kind: 'reencode', max: 1280, quality: 0.7 },
      { kind: 'reencode', max: 1024, quality: 0.6 },
    ];
    let lastErr: any = null;
    for (let i = 0; i < attempts.length; i++) {
      const it = attempts[i];
      const f: UploadFilePart =
        it.kind === 'file'
          ? it.file
          : await reencodeToJPEG(first.uri, {
              max: it.max,
              quality: it.quality,
            });

      const form = new FormData();
      form.append('file', { uri: f.uri, name: f.name, type: f.type } as any);
      try {
        const res = await axios.post(UPLOAD_ENDPOINT, form, {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 20000,
        });
        let url =
          res?.data?.url ??
          res?.data?.Location ??
          res?.data?.path ??
          res?.data?.imageUrl ??
          res?.data?.filename ??
          '';

        // ✅ 서버가 파일명만 줄 때 보정 (/uploads 프리픽스 강제)
        if (url && !/^(https?:|file:)/i.test(url)) {
          const clean = String(url).trim().replace(/^\/+|^\\+/, '').replace(/\\/g, '/');
          url = clean.includes('/') ? `/${clean}` : `/uploads/${clean}`;
        }
        if (!url) throw new Error('업로드 응답에 URL이 없습니다.');
        return url as string;
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 600 * Math.pow(2, i)));
        continue;
      }
    }
    throw lastErr || new Error('업로드 실패');
  };

  const getImageMediaTypes = () => {
    const anyP: any = ImagePicker as any;
    if (anyP?.MediaType) {
      const img =
        anyP.MediaType.image ??
        anyP.MediaType.Images ??
        anyP.MediaType.images ??
        anyP.MediaType.Image;
      return [img]; // Expo SDK 52+ 권장: 배열로 전달
    }
    // 하위 호환
    return (ImagePicker as any).MediaTypeOptions?.Images ??
      (ImagePicker as any).MediaTypeOptions?.All;
  };

  const pickAndSendImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('권한 필요', '사진 접근 권한이 필요합니다. 설정에서 허용해 주세요.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: getImageMediaTypes() as any,
        allowsEditing: false,
        quality: 1,
        allowsMultipleSelection: false,
      });
      if (result.canceled) return;

      const asset = result.assets?.[0];
      if (!asset || !roomId) return;

      const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // 로컬 미리보기 버블(임시 file://)
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          room_id: roomId,
          sender_id: params.meId,
          content: '',
          image_url: asset.uri, // file:// — 내 폰 프리뷰
          is_read: 0,
          created_at: new Date().toISOString(),
          clientId,
          pending: true, // 업로드 진행중 오버레이
        },
      ]);

      // === 3) 업로드 성공 후: 정규화 + pending 해제 + 정규화된 URL로 전송 ===
      const url = await uploadImage(asset);
      const absUrl = normalizeImageUrl(url);

      // 업로드 성공 시, 내 버블에 최종 URL 반영 + pending 해제
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.clientId === clientId);
        if (idx < 0) return prev;
        const copy = [...prev];
        copy[idx] = { ...copy[idx], image_url: absUrl, pending: false };
        return copy;
      });

      // 상대/서버로도 정규화된 URL을 보냄
      try {
        wsRef.current?.send(
          JSON.stringify({
            type: 'message',
            roomId,
            senderId: params.meId,
            contentType: 'image',
            image: absUrl,
            content: absUrl,
            clientId,
          }),
        );
      } catch {
        Alert.alert('전송 실패', '네트워크 상태를 확인해주세요.');
      }
    } catch (e: any) {
      Alert.alert('이미지 선택/업로드 실패', e?.message ?? '다시 시도해 주세요.');
    }
  };

  // ✅ URL 절대화/보정
  const normalizeImageUrl = (raw?: string | null) => {
    if (!raw) return '';
    const s = String(raw).trim();
    if (!s) return '';

    // 절대 URL(file/http/https) → 그대로 사용 (단, /uploads를 다른 호스트로 보낸 경우 서버 호스트로 보정)
    if (/^(https?:|file:)\/\//i.test(s)) {
      try {
        const u = new URL(s);
        if (u.protocol.startsWith('http') && u.pathname.startsWith('/uploads')) {
          const base = new URL(SERVER);
          return `${base.origin}${u.pathname}${u.search || ''}`;
        }
      } catch {}
      return s;
    }

    // //xxxx → http: 보정
    if (s.startsWith('//')) return `http:${s}`;

    // 상대경로/파일명만 온 경우 → SERVER 기준 절대화
    const base = SERVER.replace(/\/+$/, '');
    let path = s.replace(/^\/+|^\\+/, '').replace(/\\/g, '/');

    // 파일명만 내려올 수 있으니 /uploads prefix 보정
    if (!path.includes('/')) path = `uploads/${path}`;

    return `${base}/${path}`;
  };

  // ---- 렌더
  const renderItem = ({ item }: { item: Msg }) => {
    if ((item.sender_id || '').toUpperCase() === 'SYSTEM') {
      // TRADE_PROPOSE 시스템 메시지 포맷 처리
      const propose = String(item.content || '').match(
        /^__TRADE_PROPOSE__\|([^|]+)\|([^|]+)\|(.+)$/,
      );
      if (propose) {
        const nick = propose[1];
        const place = propose[2];
        const whenRaw = propose[3];
        let datePart = whenRaw;
        let timePart = '';
        const parts = whenRaw.split(/\s+/);
        if (parts.length >= 2) {
          datePart = parts[0];
          timePart = parts[1];
        }
        return (
          <View style={{ alignItems: 'center', marginVertical: 8 }}>
            <Text style={styles.systemText}>
              상대방께서 거래 일정을 입력하였습니다. |{nick}|{place}|{datePart}
              {timePart ? `|${timePart}` : ''}
            </Text>
          </View>
        );
      }

      const highlight =
        item.content === '거래가 체결되었습니다.' ||
        /거래\s*확정/.test(String(item.content));
      return (
        <View style={{ alignItems: 'center', marginVertical: 8 }}>
          <Text style={highlight ? styles.systemHighlight : styles.systemText}>
            {item.content}
          </Text>
        </View>
      );
    }

    const mine = item.sender_id === params.meId;
    const isImage =
      !!item.image_url || /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i.test(item.content || '');
    const imageUri = item.image_url || (isImage ? item.content : undefined);

    return (
      <View style={[styles.row, mine ? styles.right : styles.left]}>
        {!mine ? (
          <TouchableOpacity
            onPress={() => nav.navigate('Review', { userId: item.sender_id })}
          >
            {params.image ? (
              <Image source={{ uri: params.image }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarSp} />
            )}
          </TouchableOpacity>
        ) : (
          <View style={styles.avatarSp} />
        )}

        <View
          style={[
            styles.bubble,
            mine ? styles.bubbleMe : styles.bubbleYou,
            item.pending && styles.bubblePending,
          ]}
        >
          {imageUri ? (
            <View>
              <Image source={{ uri: imageUri }} style={styles.photo} />
              {item.pending && (
                <View className="overlay" style={styles.photoOverlay}>
                  <ActivityIndicator />
                  <Text style={styles.uploadingText}>업로드 중…</Text>
                </View>
              )}
              <Text style={styles.meta}>
                {new Date(item.created_at).toLocaleTimeString()}
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.txt}>{item.content}</Text>
              <Text style={styles.meta}>
                {new Date(item.created_at).toLocaleTimeString()}
              </Text>
            </>
          )}
        </View>
      </View>
    );
  };

  // ---- 하단 거래 바
  const TradeBar = () => (
    <View style={styles.tradeBar}>
      {tradeConfirmed ? (
        <>
          <Text style={styles.tradeInfo}>✅ 거래가 체결되었습니다.</Text>
          {isBuyer ? (
            <TouchableOpacity
              style={styles.reviewBtn}
              onPress={() =>
                nav.navigate('WriteReview', { targetNick: params.sellerId })
              }
              activeOpacity={0.9}
            >
              <Text style={styles.reviewBtnText}>후기 작성하기</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.sellerNotice}>구매자에게 후기를 요청해 주세요.</Text>
          )}
        </>
      ) : (
        <>
          {!!myTrade && (
            <Text style={styles.pendingText}>
              내 일정: {myTrade.place} · {myTrade.time}
            </Text>
          )}
          {!!peerTrade && (
            <Text style={styles.pendingText}>
              상대 일정: {peerTrade.place} · {peerTrade.time}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              style={[styles.confirmBtn, { flex: 1 }]}
              onPress={() => setTradeModal(true)}
              activeOpacity={0.9}
            >
              <Text style={styles.confirmText}>거래 일정 선택</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.confirmBtn, { flex: 1 }]}
              onPress={handleConfirm}
              activeOpacity={0.9}
              disabled={!myTrade || !peerTrade}
            >
              <Text style={styles.confirmText}>거래 확정</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );

  // ======= JSX =======
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#eaeaea' }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.bottom : 0}
    >
      <FlatList
        data={messages}
        keyExtractor={(it) => (it.clientId ? `c:${it.clientId}` : `s:${it.id}`)}
        renderItem={renderItem}
        contentContainerStyle={[
            styles.list,
            {
              paddingBottom:
                insets.bottom + INPUT_HEIGHT + 120 + (kbVisible ? KB_BUMP : 0),
            },
          ]}
      />

      <TradeBar />

      <View
        style={[
          styles.inputBar,
          { marginBottom: insets.bottom + 8 + (kbVisible ? KB_BUMP : 0) },
        ]}
      >
        <TouchableOpacity
          style={styles.attachBtn}
          onPress={pickAndSendImage}
          activeOpacity={0.8}
        >
          <Text style={styles.attachIcon}>📷</Text>
        </TouchableOpacity>
        <TextInput
          style={styles.input}
          placeholder="메시지를 입력하세요"
          placeholderTextColor="#777"
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        <TouchableOpacity style={styles.sendBtn} onPress={send} activeOpacity={0.8}>
          <Text style={styles.sendText}>전송</Text>
        </TouchableOpacity>
      </View>

      {/* 일정 선택 모달 */}
      <Modal
        visible={tradeModal}
        animationType="slide"
        transparent
        onRequestClose={() => setTradeModal(false)}
      >
        <View style={styles.modalWrap}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>거래 일정 선택</Text>
            <TextInput
              value={tradePlace}
              onChangeText={setTradePlace}
              placeholder="장소 (예: OO역 3번 출구)"
              style={styles.modalInput}
            />

            <View className="row" style={styles.selectRow}>
              <Text style={styles.selectLabel}>날짜</Text>
              <Pressable
                style={styles.selectValue}
                onPress={() =>
                  Platform.OS === 'android'
                    ? openAndroidPicker('date')
                    : setIosPickerMode('date')
                }
              >
                <Text>{fmtDate(tradeDate)}</Text>
              </Pressable>
            </View>

            <View style={styles.selectRow}>
              <Text style={styles.selectLabel}>시간</Text>
              <Pressable
                style={styles.selectValue}
                onPress={() =>
                  Platform.OS === 'android'
                    ? openAndroidTimeKeyboard()
                    : setIosPickerMode('time')
                }
              >
                <Text>{fmtTime(tradeDate)}</Text>
              </Pressable>
            </View>

            {Platform.OS === 'ios' && iosPickerMode && (
              <View style={styles.iosPickerSlot}>
                <DateTimePicker
                  value={tradeDate}
                  mode={iosPickerMode}
                  minuteInterval={1}
                  display="spinner"
                  onChange={(_e: DateTimePickerEvent, d?: Date) => {
                    if (!d) return;
                    setTradeDate(mergePicked(tradeDate, d, iosPickerMode));
                  }}
                />
                <View style={{ alignItems: 'flex-end' }}>
                  <Pressable onPress={() => setIosPickerMode(null)}>
                    <Text
                      style={{
                        paddingVertical: 6,
                        paddingHorizontal: 8,
                        fontWeight: '700',
                      }}
                    >
                      완료
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            <Text style={{ marginTop: 8, color: '#333' }}>
              선택한 시간: {fmtDateTime(tradeDate)}
            </Text>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: '#ddd' }]}
                onPress={() => setTradeModal(false)}
              >
                <Text>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, { backgroundColor: ACCENT }]}
                onPress={sendTradeProposal}
              >
                <Text style={{ fontWeight: '700' }}>보내기</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Android 시간 입력 모달 */}
      {Platform.OS === 'android' && (
        <Modal
          visible={timeKbOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setTimeKbOpen(false)}
        >
          <View style={styles.modalWrap}>
            <View style={[styles.modalCard, { width: '86%' }]}>
              <Text style={styles.kbTitle}>시간 설정</Text>
              <Text style={{ marginTop: 8, color: '#444' }}>시간 입력</Text>

              <View style={styles.kbRow}>
                <View style={styles.kbField}>
                  <TextInput
                    value={timeH}
                    onChangeText={(t) =>
                      setTimeH(t.replace(/[^0-9]/g, '').slice(0, 2))
                    }
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="HH"
                    style={styles.kbInput}
                    selectTextOnFocus
                  />
                  <Text style={styles.kbLabel}>시</Text>
                </View>
                <Text style={styles.kbColon}>:</Text>
                <View style={styles.kbField}>
                  <TextInput
                    value={timeM}
                    onChangeText={(t) =>
                      setTimeM(t.replace(/[^0-9]/g, '').slice(0, 2))
                    }
                    keyboardType="number-pad"
                    maxLength={2}
                    placeholder="MM"
                    style={styles.kbInput}
                    selectTextOnFocus
                  />
                  <Text style={styles.kbLabel}>분</Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: '#ddd' }]}
                  onPress={() => setTimeKbOpen(false)}
                >
                  <Text>취소</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalBtn, { backgroundColor: ACCENT }]}
                  onPress={() => {
                    const h = Math.min(23, Math.max(0, parseInt(timeH || '0', 10)));
                    const m = Math.min(59, Math.max(0, parseInt(timeM || '0', 10)));
                    const merged = new Date(tradeDate);
                    merged.setHours(h, m, 0, 0);
                    setTradeDate(merged);
                    setTimeKbOpen(false);
                  }}
                >
                  <Text style={{ fontWeight: '700' }}>확인</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </KeyboardAvoidingView>
  );
}

// ===== 스타일 =====
const styles = StyleSheet.create({
  list: { padding: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 8 },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  avatar: { width: 28, height: 28, borderRadius: 14, marginRight: 8 },
  avatarSp: { width: 28, height: 28, marginRight: 8 },

  bubble: { maxWidth: '75%', padding: 10, borderRadius: 12, position: 'relative' },
  bubbleMe: { backgroundColor: ACCENT, borderTopRightRadius: 4 },
  bubbleYou: { backgroundColor: '#fff', borderTopLeftRadius: 4 },
  bubblePending: { opacity: 0.75 },

  txt: { color: '#000', fontSize: 16 },
  meta: { color: '#555', fontSize: 10, marginTop: 4, textAlign: 'right' },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#eaeaea',
  },
  attachBtn: {
    width: INPUT_HEIGHT,
    height: INPUT_HEIGHT,
    borderRadius: 999,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachIcon: { fontSize: 18 },
  input: {
    flex: 1,
    height: INPUT_HEIGHT,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 14,
  },
  sendBtn: {
    height: INPUT_HEIGHT,
    paddingHorizontal: 16,
    backgroundColor: ACCENT,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { color: '#000', fontWeight: '700' },

  // 헤더의 거래 취소 버튼
  cancelBtn: {
    backgroundColor: DANGER,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  cancelBtnDisabled: { backgroundColor: '#ffc1bc' },
  cancelBtnText: { color: '#fff', fontWeight: '800' },

  tradeBar: {
    backgroundColor: '#f6f6f6',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#e5e5e5',
    gap: 6,
  },
  confirmBtn: {
    backgroundColor: ACCENT,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmText: { fontWeight: '800', color: '#000' },
  pendingText: { color: '#555' },
  reviewBtn: {
    backgroundColor: ACCENT,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  reviewBtnText: { fontWeight: '800', color: '#000' },
  tradeInfo: { fontWeight: '700', color: '#111' },
  sellerNotice: { color: '#777', fontSize: 12, marginTop: 2 },

  modalWrap: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: { width: '100%', backgroundColor: '#fff', borderRadius: 14, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#000' },
  modalInput: {
    backgroundColor: '#f6f6f6',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  selectRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  selectLabel: { width: 56, color: '#555' },
  selectValue: {
    flex: 1,
    backgroundColor: '#f6f6f6',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  iosPickerSlot: {
    marginTop: 10,
    backgroundColor: '#f6f6f6',
    borderRadius: 12,
    padding: 8,
  },

  // Android 시간 입력 모달용
  kbTitle: { fontSize: 16, fontWeight: '700', color: '#000' },
  kbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 10,
  },
  kbField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f6f6f6',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  kbInput: { width: 48, textAlign: 'center', fontSize: 18, color: '#000' },
  kbLabel: { color: '#666' },
  kbColon: { fontSize: 18, fontWeight: '700' },

  // 모달 버튼 (TS 에러 방지용 정의)
  modalBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },

  systemText: { color: '#555', fontStyle: 'italic' },
  systemHighlight: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    color: '#000',
    fontWeight: '800',
  },

  photo: { width: 220, height: 220, borderRadius: 10, backgroundColor: '#ddd' },
  photoOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadingText: { marginTop: 6, fontSize: 12, color: '#000' },
});
