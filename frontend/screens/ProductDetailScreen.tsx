// screens/ProductDetailScreen.tsx
import { MaterialIcons } from '@expo/vector-icons'; // 🔹 아이콘
import AsyncStorage from '@react-native-async-storage/async-storage';
import DateTimePicker, { AndroidNativeProps, DateTimePickerAndroid, DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { GestureHandlerRootView } from 'react-native-gesture-handler';
import ImageViewing from 'react-native-image-viewing';

// 🆕 즐겨찾기 유틸(로컬 저장)
import { ensureFavoriteItem, isFavorite, toggleFavorite } from '../utils/favorites';

const SERVER = 'http://localhost:5000';
const ACCENT = '#2ede6e';
const DISABLED = '#c9c9c9';
const STEP_MINUTES = 5;

const { width: SCREEN_WIDTH } = Dimensions.get('window');

type RouteParams = { id: number };

type Product = {
  product_id: number;
  title: string;
  price: number | string;
  image?: string | string[] | null;
  seller_id: string;
  description?: string | null;
  created_at?: string;
  registered_at?: string;
  quantity?: number;
  trade_method?: string;
  is_auction?: number | string;
  [key: string]: any;
};

type TimeoutId = ReturnType<typeof setTimeout>;
const SKEY = (pid: number) => `auctionSchedule:${pid}`;

export default function ProductDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { id } = (route.params || {}) as RouteParams;

  const [loading, setLoading] = useState(true);
  const [product, setProduct] = useState<Product | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [meNick, setMeNick] = useState<string>('');
  const [tab, setTab] = useState<'detail' | 'review'>('detail');

  // 🆕 즐겨찾기 상태
  const [fav, setFav] = useState(false);

  // ----- 후기 타입/상태 -----
  type Review = {
    id: number;
    reviewer_id: string;
    reviewer_name?: string;            // ✅ 닉네임
    reviewer_profile?: string | null;  // ✅ 프로필 이미지
    target_id: string;
    rating: number;         // 0~5
    comment: string;
    created_at?: string;
  };

  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [sellerUserId, setSellerUserId] = useState<string | null>(null);

  // 간단한 GET 순차 시도 유틸
  async function tryGet<T = any>(urls: string[]): Promise<T | null> {
    for (const url of urls) {
      try {
        const r = await axios.get(url);
        if (r?.data) return r.data;
      } catch { }
    }
    return null;
  }

  // 닉네임 -> userid 해석 시도
  const resolveUserIdByNickname = useCallback(async (nickname: string) => {
    // 1) 전용 엔드포인트가 있을 수 있음
    const d1 = await tryGet<{ userid?: string }>([
      `${SERVER}/users/resolve?nickname=${encodeURIComponent(nickname)}`,
      `${SERVER}/users/by-nickname?nickname=${encodeURIComponent(nickname)}`,
      `${SERVER}/users/find?nickname=${encodeURIComponent(nickname)}`
    ]);
    if (d1?.userid) return String(d1.userid);

    // 2) 프로필류 응답에서 userid 추출
    const d2: any = await tryGet<any>([
      `${SERVER}/users/profile?nickname=${encodeURIComponent(nickname)}`,
      `${SERVER}/users/detail?nickname=${encodeURIComponent(nickname)}`
    ]);
    const guessed = d2?.user?.userid || d2?.userid;
    if (guessed) return String(guessed);

    // 3) 없으면 닉네임을 그대로 userid로 간주(환경에 따라 다름)
    return nickname || null;
  }, []);


  // ====== 이미지 캐러셀/뷰어 상태 ======
  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const carouselRef = useRef<FlatList<string>>(null);

  // ====== 경매 관련 상태 ======
  const [auctionModalOpen, setAuctionModalOpen] = useState(false);
  const startTimerRef = useRef<TimeoutId | null>(null);
  const endTimerRef = useRef<TimeoutId | null>(null);
  const [scheduledStartAt, setScheduledStartAt] = useState<number | null>(null);
  const [scheduledEndAt, setScheduledEndAt] = useState<number | null>(null);
  const [auctionDate, setAuctionDate] = useState<Date>(() => new Date(Date.now() + 5 * 60_000));
  const [iosPickerMode, setIosPickerMode] = useState<'date' | 'time' | null>(null);
  const [timeKbOpen, setTimeKbOpen] = useState(false);
  const [timeH, setTimeH] = useState('00');
  const [timeM, setTimeM] = useState('00');

  // ====== 판매여부 표기 ======
  const [sold, setSold] = useState(false);
  useEffect(() => {
    const checkSold = async () => {
      try {
        const raw = await AsyncStorage.getItem('@soldProducts');
        const arr = raw ? JSON.parse(raw) : [];
        setSold(Array.isArray(arr) && arr.includes(Number(id)));
      } catch {
        setSold(false);
      }
    };
    checkSold();
    const unsub = navigation.addListener?.('focus', checkSold);
    return () => {
      unsub && unsub();
    };
  }, [id, navigation]);

  // ==== 강력한 이미지 수집기 ====
  const imageUrls: string[] = useMemo(() => {
    const urls: string[] = [];

    const joinUrl = (base: string, path: string) => {
      const b = String(base || '').replace(/\/+$/, '');
      const p = String(path || '')
        .replace(/^\/+|^\\+/, '')
        .replace(/\\/g, '/');
      return `${b}/${p}`;
    };

    const normalize = (v: any): string | null => {
  if (!v && v !== 0) return null;
  let s = String(v).trim();
  if (!s) return null;

  // JSON 형태 처리
  if (s.startsWith("['") || s.startsWith('["')) {
    try {
      const arr = JSON.parse(s.replace(/'/g, '"'));
      if (Array.isArray(arr)) {
        arr.forEach((x) => pushIf(x));
        return null;
      }
    } catch { }
  }

  // ✅ 절대주소라도 /uploads 경로면 SERVER로 호스트 강제 통일
  if (/^(https?:|file:)\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (u.pathname.startsWith('/uploads')) {
        const base = new URL(SERVER);
        return `${base.origin}${u.pathname}${u.search || ''}`;
      }
    } catch { }
    return s; // 다른 절대주소는 그대로 사용
  }

  if (s.startsWith('//')) return `http:${s}`;

  // 상대경로 처리
  if (s.startsWith('/') || s.startsWith('uploads') || s.startsWith('images')) {
    return joinUrl(SERVER, s);
  }

  return joinUrl(SERVER, `/${s}`);
};

    const pushIf = (val: any) => {
      if (val == null) return;
      if (typeof val === 'object' && !Array.isArray(val)) {
        const cand = (val.url ?? val.src ?? val.uri ?? val.path ?? '').toString();
        const u = normalize(cand);
        if (u && !urls.includes(u)) urls.push(u);
        return;
      }
      if (Array.isArray(val)) {
        val.forEach((x) => pushIf(x));
        return;
      }
      const str = String(val).trim();
      if (!str) return;
      if (str.startsWith('[')) {
        try {
          const arr = JSON.parse(str.replace(/'/g, '"'));
          if (Array.isArray(arr)) arr.forEach((x) => pushIf(x));
          return;
        } catch { }
      }
      if (/[;,|]/.test(str)) {
        str.split(/[;,|]/).map((x) => x.trim()).forEach((x) => pushIf(x));
        return;
      }
      const u = normalize(str);
      if (u && !urls.includes(u)) urls.push(u);
    };

    const p: any = product || {};

    // Preferred keys
    pushIf(p.images);
    pushIf(p.image_urls);
    pushIf(p.images_csv);

    // Legacy keys and numbered variants
    ['image', 'image1', 'image2', 'image3', 'img', 'img1', 'img2', 'img3', 'photo', 'photo1', 'photo2', 'photo3', 'imageUrl', 'imageURL', 'thumbnail', 'thumb']
      .forEach((k) => pushIf(p[k]));

    // Generic scan
    Object.keys(p).forEach((k) => {
      if (/(^|_)(image|img|photo)(s|\d+|_url|_urls|Url|URL)?$/i.test(k)) pushIf(p[k]);
    });

    if (__DEV__) {
      try {
        console.log('[ProductDetail] keys:', Object.keys(p));
        console.log('[ProductDetail] collected images:', urls);
      } catch { }
    }

    return urls.slice(0, 10);
  }, [product]);

  const imageUri = useMemo(() => imageUrls[0], [imageUrls]);

  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtDateTime = (d: Date) => `${fmtDate(d)} ${fmtTime(d)}`;

  const roundToStep = (date: Date, step = STEP_MINUTES) => {
    const d = new Date(date);
    const mins = d.getMinutes();
    const rounded = Math.round(mins / step) * step;
    d.setSeconds(0, 0);
    d.setMinutes(Math.min(55, rounded));
    return d;
  };

  const mergePicked = (base: Date, picked: Date, mode: 'date' | 'time') => {
    if (mode === 'date') {
      return new Date(
        picked.getFullYear(),
        picked.getMonth(),
        picked.getDate(),
        base.getHours(),
        base.getMinutes(),
        0,
        0,
      );
    }
    return new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      picked.getHours(),
      picked.getMinutes(),
      0,
      0,
    );
  };

  const openAndroidTimeKeyboard = () => {
    const d = new Date(auctionDate);
    setTimeH(pad(d.getHours()));
    setTimeM(pad(d.getMinutes()));
    setTimeKbOpen(true);
  };

  const openAndroidPicker = (mode: AndroidNativeProps['mode']) => {
    if (mode === 'time') {
      openAndroidTimeKeyboard();
      return;
    }
    DateTimePickerAndroid.open({
      value: auctionDate,
      mode,
      is24Hour: true,
      onChange: (event: DateTimePickerEvent, selected?: Date) => {
        if (event.type !== 'set' || !selected) return;
        const merged = mergePicked(auctionDate, selected, 'date');
        setAuctionDate(merged);
      },
    });
  };

  useEffect(() => {
    (async () => {
      const nick =
        (await AsyncStorage.getItem('nickname')) ||
        (await AsyncStorage.getItem('userNickname')) ||
        (await AsyncStorage.getItem('@nickname')) ||
        (await AsyncStorage.getItem('@userNickname')) ||
        (await AsyncStorage.getItem('id')) ||
        (await AsyncStorage.getItem('@id')) ||
        (await AsyncStorage.getItem('userId')) ||
        (await AsyncStorage.getItem('@userId')) ||
        '';
      setMeNick(nick);
    })();
  }, []);

  // 🆕 상세 재조회 함수 추가 (기존 코드 유지)
  const refetchProduct = useCallback(async () => {
    try {
      const urls = [`${SERVER}/products/${id}`, `${SERVER}/products/detail/${id}`];
      let res: any;
      for (const u of urls) {
        try {
          const r = await axios.get(u);
          res = r;
          if (r?.data?.success) break;
        } catch { }
      }
      const p: Product | undefined = res?.data?.product;
      if (p) {
        setProduct(p);
        navigation.setOptions?.({ title: p.title });
      }
    } catch { }
  }, [id, navigation]);

  // ✅ 추가: 후기 목록 로딩에 필요한 닉네임→userid 안전 해석
  const resolveUserIdByNicknameSafe = useCallback(async (nickname: string) => {
    try {
      const r = await axios.get(`${SERVER}/reviews/resolve-user`, { params: { nickname } });
      if (r?.data?.success && r.data.user?.userid) return String(r.data.user.userid);
    } catch { /* 폴백 */ }
    return await resolveUserIdByNickname(nickname);
  }, [resolveUserIdByNickname]);

  // ✅ 추가: 후기 목록 로딩
  useEffect(() => {
    let cancelled = false;
    const loadReviews = async () => {
      if (tab !== 'review') return;
      if (!product?.seller_id) return;
      setReviewsLoading(true);
      try {
        const uid = await resolveUserIdByNicknameSafe(product.seller_id);
        if (cancelled) return;
        setSellerUserId(uid);
        if (!uid) { setReviews([]); return; }
        const r = await axios.get(`${SERVER}/reviews/${encodeURIComponent(uid)}`);
        const arr = r?.data?.reviews ?? r?.data?.list ?? (Array.isArray(r?.data) ? r.data : []);
        setReviews(Array.isArray(arr) ? arr : []);
      } catch {
        if (!cancelled) setReviews([]);
      } finally {
        if (!cancelled) setReviewsLoading(false);
      }
    };
    loadReviews();
    return () => { cancelled = true; };
  }, [tab, product?.seller_id, resolveUserIdByNicknameSafe]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const urls = [`${SERVER}/products/${id}`, `${SERVER}/products/detail/${id}`];
        let res: any;
        for (const u of urls) {
          try {
            const r = await axios.get(u);
            res = r;
            if (r?.data?.success) break;
          } catch { }
        }
        const p: Product | undefined = res?.data?.product;
        if (!active) return;
        if (!p) {
          Alert.alert('오류', '상품 정보를 불러오지 못했습니다.');
          setProduct(null);
        } else {
          setProduct(p);
          navigation.setOptions?.({ title: p.title });
        }
      } catch {
        Alert.alert('오류', '네트워크 오류');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, navigation]);

  // 🆕 화면에 다시 포커스될 때 상세 재조회 (수정 후 복귀 시 반영)
  useEffect(() => {
    const unsub = navigation.addListener?.('focus', refetchProduct);
    return () => { unsub && unsub(); };
  }, [navigation, refetchProduct]);

  useEffect(() => {
    return () => {
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
      if (endTimerRef.current) clearTimeout(endTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const pid = product?.product_id;
    if (!pid) return;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(SKEY(pid));
        if (!raw) return;
        const parsed = JSON.parse(raw) as { start: number; end: number };
        const now = Date.now();
        if (!parsed?.start || !parsed?.end || now >= parsed.end) {
          await AsyncStorage.removeItem(SKEY(pid));
          setScheduledStartAt(null);
          setScheduledEndAt(null);
          return;
        }
        setScheduledStartAt(parsed.start);
        setScheduledEndAt(parsed.end);

        if (now < parsed.start) {
          const delay = parsed.start - now;
          if (startTimerRef.current) clearTimeout(startTimerRef.current);
          startTimerRef.current = setTimeout(() => {
            const realEnd = Date.now() + 60_000;
            setScheduledEndAt(realEnd);
            AsyncStorage.setItem(
              SKEY(pid),
              JSON.stringify({ start: parsed.start, end: realEnd }),
            ).catch(() => { });
            if (endTimerRef.current) clearTimeout(endTimerRef.current);
            endTimerRef.current = setTimeout(async () => {
              setScheduledStartAt(null);
              setScheduledEndAt(null);
              await AsyncStorage.removeItem(SKEY(pid));
              Alert.alert('경매 종료', '1분 경매가 종료되었습니다.');
            }, 60_000);
            navigation.navigate('Auction', {
              productId: pid,
              startAt: new Date(),
              endAt: new Date(realEnd),
            });
          }, delay);
        } else {
          const remain = parsed.end - now;
          if (endTimerRef.current) clearTimeout(endTimerRef.current);
          endTimerRef.current = setTimeout(async () => {
            setScheduledStartAt(null);
            setScheduledEndAt(null);
            await AsyncStorage.removeItem(SKEY(pid));
            Alert.alert('경매 종료', '1분 경매가 종료되었습니다.');
          }, Math.max(0, remain));
        }
      } catch { }
    })();
  }, [product?.product_id, navigation]);

  const onAuction = useCallback(() => {
    if (!product) return;
    navigation.navigate('Auction', { productId: product.product_id });
  }, [navigation, product]);

  const fetchServerScheduleMs = async (
    pid: number,
  ): Promise<{ start?: number; end?: number } | null> => {
    try {
      const r = await axios.get(`${SERVER}/auction/schedule`, {
        params: { productId: pid },
      });
      const sch = r?.data?.schedule;
      if (!sch) return null;
      const start =
        sch.start_ms ??
        (sch.start_at ? Date.parse(String(sch.start_at).replace(' ', 'T')) : undefined);
      const end =
        sch.end_ms ??
        (sch.end_at ? Date.parse(String(sch.end_at).replace(' ', 'T')) : undefined);
      return { start, end };
    } catch {
      return null;
    }
  };

  const handleAuctionPress = useCallback(async () => {
    if (!product) return;

    const enabled = String(product.is_auction ?? '0') === '1';
    const isSeller =
      meNick.trim().toLowerCase() ===
      String(product.seller_id || '').trim().toLowerCase();

    if (!isSeller) {
      const sch = await fetchServerScheduleMs(product.product_id);
      const start = sch?.start;
      const end = sch?.end;
      const now = Date.now();

      if (!start || !end) {
        Alert.alert('안내', '판매자가 아직 경매를 시작하지 않았습니다.');
        return;
      }
      if (now < start) {
        Alert.alert('안내', `경매는 ${new Date(start).toLocaleString()}에 시작됩니다.`);
        return;
      }
      if (now >= end) {
        Alert.alert('안내', '경매가 이미 종료되었습니다.');
        return;
      }
      navigation.navigate('Auction', { productId: product.product_id });
      return;
    }

    const now = Date.now();
    if (
      scheduledStartAt &&
      scheduledEndAt &&
      now >= scheduledStartAt &&
      now <= scheduledEndAt
    ) {
      navigation.navigate('Auction', { productId: product.product_id });
      return;
    }

    if (!enabled) {
      Alert.alert('안내', '경매가 비활성화 되어있습니다.');
      return;
    }
    if (scheduledStartAt && now < scheduledStartAt) {
      Alert.alert(
        '안내',
        `이미 시간을 입력하셨습니다.\n시작 예정: ${new Date(
          scheduledStartAt,
        ).toLocaleString()}`,
      );
      return;
    }
    setAuctionDate(roundToStep(new Date(Date.now() + 5 * 60_000)));
    setAuctionModalOpen(true);
  }, [meNick, product, scheduledEndAt, scheduledStartAt, navigation]);

  const onChat = useCallback(() => {
    if (!product) return;
    if (!meNick.trim()) {
      Alert.alert('로그인 필요', '채팅을 이용하려면 로그인 후 다시 시도하세요.');
      return;
    }
    if (chatBusy) return;

    setChatBusy(true);
    navigation.navigate('Chat', {
      productId: Number(product.product_id),
      sellerId: String(product.seller_id || ''),
      meId: meNick,
      title: product.title,
      price: Number(product.price) || 0,
      image: imageUri,
    });
    setChatBusy(false);
  }, [chatBusy, imageUri, meNick, navigation, product]);

  const onBuy = useCallback(() => {
    if (!product) return;
    navigation.navigate('Purchase', { productId: product.product_id });
  }, [navigation, product]);

  const saveSchedule = async (pid: number, start: number, end: number) => {
    try {
      await AsyncStorage.setItem(SKEY(pid), JSON.stringify({ start, end }));
    } catch { }
  };
  const clearSchedule = async (pid: number) => {
    try {
      await AsyncStorage.removeItem(SKEY(pid));
    } catch { }
  };

  const scheduleAuction = async (start: Date) => {
    if (!product) return;
    if (startTimerRef.current) clearTimeout(startTimerRef.current);
    if (endTimerRef.current) clearTimeout(endTimerRef.current);

    const now = Date.now();
    const startMs = Math.max(now, start.getTime());
    const plannedEnd = startMs + 60_000;

    setScheduledStartAt(startMs);
    setScheduledEndAt(plannedEnd);
    await saveSchedule(product.product_id, startMs, plannedEnd);

    try {
      await axios.post(`${SERVER}/auction/schedule`, {
        productId: product.product_id,
        startAt: new Date(startMs).toISOString(),
        endAt: new Date(plannedEnd).toISOString(),
      });
    } catch (e) {
      Alert.alert(
        '안내',
        '서버 스케줄 저장에 실패했습니다. 다른 기기/웹에서 경매가 표시되지 않을 수 있습니다.',
      );
    }

    const delay = Math.max(0, startMs - now);
    startTimerRef.current = setTimeout(() => {
      const realEnd = Date.now() + 60_000;
      setScheduledEndAt(realEnd);
      saveSchedule(product.product_id, startMs, realEnd);

      endTimerRef.current = setTimeout(async () => {
        setScheduledStartAt(null);
        setScheduledEndAt(null);
        await clearSchedule(product.product_id);
        Alert.alert('경매 종료', '1분 경매가 종료되었습니다.');
      }, 60_000);

      navigation.navigate('Auction', {
        productId: product.product_id,
        startAt: new Date(),
        endAt: new Date(realEnd),
      });
    }, delay);

    Alert.alert(
      '예약 완료',
      `${new Date(startMs).toLocaleString()} 부터 1분간 경매가 진행됩니다.`,
    );
  };

  const scrollToIndex = (index: number, animated = true) => {
    try {
      carouselRef.current?.scrollToIndex({ index, animated });
    } catch { }
  };

  const onCarouselScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / SCREEN_WIDTH);
    if (idx !== currentIndex) setCurrentIndex(idx);
  };

  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (!viewableItems?.length) return;
    const idx = viewableItems[0]?.index ?? 0;
    if (typeof idx === 'number' && idx !== currentIndex) setCurrentIndex(idx);
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;

  // 🔹 본인(판매자) 여부
  const isSeller =
    meNick.trim().toLowerCase() === String(product?.seller_id || '').trim().toLowerCase();

  // 🔹 수정/삭제 핸들러
  const handleEdit = () => {
    if (!product) return;
    navigation.navigate('ProductModification', {
      productId: product.product_id,
      initial: {
        title: product.title,
        description: product.description || '',
        category: (product as any)?.category || '',
        price: Number(product.price) || 0,
        quantity: Number(product.quantity || 1),
        is_auction: String(product.is_auction ?? '0') === '1' ? 1 : 0,
        images: (product as any)?.images || [],
      },
    });
  };

  const handleDelete = async () => {
    if (!product) return;
    Alert.alert(
      '확인',
      '정말 이 상품을 삭제하시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            try {
              await axios.delete(`${SERVER}/products/${product.product_id}`);
              Alert.alert('완료', '상품이 삭제되었습니다.');
              navigation.goBack();
            } catch (e: any) {
              Alert.alert('오류', e?.response?.data?.message || '삭제에 실패했습니다.');
            }
          },
        },
      ],
    );
  };

  // 🆕 즐겨찾기 상태 동기화(상품 로드 후)
  useEffect(() => {
    (async () => {
      if (product?.product_id) {
        setFav(await isFavorite(Number(product.product_id)));
      }
    })();
  }, [product?.product_id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }
  if (!product) {
    return (
      <View style={styles.center}>
        <Text>상품을 찾을 수 없습니다.</Text>
      </View>
    );
  }

  const auctionEnabled = String(product.is_auction ?? '0') === '1';

  const registeredRaw =
    product.registered_at ||
    product.created_at ||
    (product as any)?.reg_date ||
    (product as any)?.createdAt;
  let registeredDate = '-';
  if (registeredRaw) {
    const d = new Date(registeredRaw);
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      registeredDate = `${y}-${m}-${day}`;
    } else {
      const s = String(registeredRaw);
      registeredDate = s.length >= 10 ? s.slice(0, 10) : s;
    }
  }
  const quantity = product.quantity ?? (product as any)?.qty ?? 1;
  const tradeMethod = product.trade_method || (product as any)?.deal_type || '직거래';

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={{ flex: 1, backgroundColor: '#efefef' }}>

        <ScrollView contentContainerStyle={{ paddingBottom: 150 }}>
          {/* === 이미지 캐러셀 === */}
          {imageUrls.length > 0 ? (
            <View>
              <FlatList
                ref={carouselRef}
                data={imageUrls}
                keyExtractor={(item, idx) => `${item}-${idx}`}
                renderItem={({ item, index }) => (
                  <Pressable
                    onPress={() => {
                      setViewerIndex(index);
                      setViewerOpen(true);
                    }}
                  >
                    <Image
                      source={{ uri: item }}
                      style={styles.image}
                      resizeMode="cover"
                    />
                  </Pressable>
                )}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onScroll={onCarouselScroll}
                scrollEventThrottle={16}
                getItemLayout={(_, i) => ({ length: SCREEN_WIDTH, offset: SCREEN_WIDTH * i, index: i })}
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
              />

              {/* 인디케이터 */}
              <View style={styles.indicatorWrap} pointerEvents="none">
                <Text style={styles.counterText}>
                  {currentIndex + 1} / {imageUrls.length}
                </Text>
                <View style={styles.dotsRow}>
                  {imageUrls.map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        i === currentIndex ? styles.dotActive : styles.dotInactive,
                      ]}
                    />
                  ))}
                </View>
              </View>
            </View>
          ) : (
            <View style={[styles.image, styles.imagePh]}>
              <Text style={{ color: '#999' }}>이미지 없음</Text>
            </View>
          )}

          {/* === 상단 카드: 제목/가격 + 우측 [⭐][수정][삭제] === */}
          <View style={styles.headerCard}>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={2}>{product.title}</Text>

              {/* 판매자: [⭐][수정][삭제] / 비판매자: [⭐] */}
              {isSeller ? (
                <View style={styles.actionsRow}>
                  {/* ⭐ 즐겨찾기 – 수정 바로 왼쪽 */}
                  <TouchableOpacity
                    onPress={async () => {
                      const ok = await toggleFavorite(ensureFavoriteItem(product, imageUri));
                      setFav(ok);
                    }}
                    style={styles.favBtn}
                    hitSlop={6}
                  >
                    <MaterialIcons name={fav ? 'star' : 'star-border'} size={22} color={fav ? '#f5a524' : '#999'} />
                  </TouchableOpacity>

                  <TouchableOpacity onPress={handleEdit} style={styles.actionChip}>
                    <MaterialIcons name="edit" size={18} color="#111" />
                    <Text style={styles.actionText}>수정</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleDelete}
                    style={[styles.actionChip, { backgroundColor: '#ffeaea' }]}
                  >
                    <MaterialIcons name="delete" size={18} color="#e74c3c" />
                    <Text style={[styles.actionText, { color: '#c0392b' }]}>삭제</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={async () => {
                    const ok = await toggleFavorite(ensureFavoriteItem(product, imageUri));
                    setFav(ok);
                  }}
                  style={styles.favBtn}
                  hitSlop={6}
                >
                  <MaterialIcons name={fav ? 'star' : 'star-border'} size={22} color={fav ? '#f5a524' : '#999'} />
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.price}>
              {isNaN(Number(product.price))
                ? String(product.price)
                : `${Number(product.price).toLocaleString()}원`}
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.tabsRow}>
              <TouchableOpacity
                style={styles.tabBtn}
                onPress={() => setTab('detail')}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.tabText,
                    tab === 'detail' ? styles.tabActive : styles.tabInactive,
                  ]}
                >
                  상세정보
                </Text>
                <View
                  style={[
                    styles.underline,
                    { backgroundColor: tab === 'detail' ? ACCENT : 'transparent' },
                  ]}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.tabBtn}
                onPress={() => setTab('review')}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.tabText,
                    tab === 'review' ? styles.tabActive : styles.tabInactive,
                  ]}
                >
                  후기
                </Text>
                <View
                  style={[
                    styles.underline,
                    { backgroundColor: tab === 'review' ? ACCENT : 'transparent' },
                  ]}
                />
              </TouchableOpacity>
            </View>

            {tab === 'detail' ? (
              <View style={{ marginTop: 12 }}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>판매자</Text>
                  <Text style={styles.infoVal}>{product.seller_id || '-'}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>등록날짜</Text>
                  <Text style={styles.infoVal}>{registeredDate}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>수량</Text>
                  <Text style={styles.infoVal}>{String(quantity)}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>거래방법</Text>
                  <Text style={styles.infoVal}>{tradeMethod}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>판매여부</Text>
                  <Text
                    style={[
                      styles.infoVal,
                      { color: sold ? '#e74c3c' : '#2ecc71', fontWeight: 'bold' },
                    ]}
                  >
                    {sold ? '판매완료' : '판매중'}
                  </Text>
                </View>

                {product.description ? (
                  <View style={styles.descBlock}>
                    <Text style={styles.descLabel}>설명</Text>
                    <Text style={styles.descText}>{product.description}</Text>
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={{ marginTop: 12 }}>
                {reviewsLoading ? (
                  <ActivityIndicator />
                ) : reviews.length === 0 ? (
                  <Text style={{ color: '#777' }}>아직 등록된 후기가 없습니다.</Text>
                ) : (
                  <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
                    {reviews.map((rv) => (
                      <View
                        key={rv.id}
                        style={{
                          borderRadius: 12,
                          backgroundColor: '#f7f7f7',
                          padding: 12,
                          shadowColor: '#000',
                          shadowOpacity: 0.05,
                          shadowRadius: 4,
                          shadowOffset: { width: 0, height: 2 },
                        }}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            marginBottom: 4,
                          }}
                        >
                          {[0, 1, 2, 3, 4].map((i) => (
                            <MaterialIcons
                              key={i}
                              name={i < rv.rating ? 'star' : 'star-border'}
                              size={18}
                              color="#f5a524"
                              style={{ marginRight: 2 }}
                            />
                          ))}
                          <Text style={{ marginLeft: 6, color: '#555' }}>
                            {rv.rating}/5
                          </Text>
                          <View style={{ flex: 1 }} />
                          <Text style={{ color: '#999' }}>
                            {rv.created_at ? rv.created_at.slice(0, 16).replace('T', ' ') : ''}
                          </Text>
                        </View>
                        <Text style={{ fontWeight: '600', marginBottom: 2 }}>
                          작성자: {rv.reviewer_name || rv.reviewer_id || '-'}
                        </Text>
                        <Text style={{ color: '#333', lineHeight: 20 }}>
                          {rv.comment}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </View>
            )}
          </View>
        </ScrollView>

        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.bottomBtn, styles.accentBtn]}
            onPress={onChat}
            disabled={chatBusy}
            activeOpacity={0.8}
          >
            <Text style={styles.bottomBtnText}>{chatBusy ? '연결중…' : '채팅'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.bottomBtn, { backgroundColor: auctionEnabled ? ACCENT : DISABLED }]}
            onPress={handleAuctionPress}
            activeOpacity={auctionEnabled ? 0.8 : 1}
          >
            <Text
              style={[
                styles.bottomBtnText,
                { color: auctionEnabled ? '#000' : '#666' },
              ]}
            >
              경매
            </Text>
          </TouchableOpacity>
        </View>

        {/* ====== 경매 시작시간 설정 모달 ====== */}
        <Modal
          visible={auctionModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setAuctionModalOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>경매 시작시간 설정</Text>
              <Text style={styles.modalHelp}>
                오타 방지: 날짜·시간 선택 또는 아래 빠른 선택을 사용하세요.
              </Text>

              <View style={styles.quickRow}>
                {[
                  { label: '지금', add: 0 },
                  { label: '5분 후', add: 5 },
                  { label: '10분 후', add: 10 },
                  { label: '15분 후', add: 15 },
                  { label: '30분 후', add: 30 },
                ].map((opt) => (
                  <Pressable
                    key={opt.label}
                    style={styles.quickChip}
                    onPress={() =>
                      setAuctionDate(
                        roundToStep(new Date(Date.now() + opt.add * 60_000)),
                      )
                    }
                  >
                    <Text style={styles.quickChipText}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.selectRow}>
                <Text style={styles.selectLabel}>날짜</Text>
                <Pressable
                  style={styles.selectValue}
                  onPress={() =>
                    Platform.OS === 'android'
                      ? openAndroidPicker('date')
                      : setIosPickerMode('date')
                  }
                >
                  <Text>{fmtDate(auctionDate)}</Text>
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
                  <Text>{fmtTime(auctionDate)}</Text>
                </Pressable>
              </View>

              {Platform.OS === 'ios' && iosPickerMode && (
                <View style={styles.iosPickerSlot}>
                  <DateTimePicker
                    value={auctionDate}
                    mode={iosPickerMode}
                    minuteInterval={1}
                    display="spinner"
                    onChange={(e: DateTimePickerEvent, d?: Date) => {
                      if (!d) return;
                      const merged = mergePicked(auctionDate, d, iosPickerMode);
                      setAuctionDate(merged);
                    }}
                  />
                  <View style={{ alignItems: 'flex-end' }}>
                    <Pressable onPress={() => setIosPickerMode(null)}>
                      <Text style={{ paddingVertical: 6, paddingHorizontal: 8, fontWeight: '700' }}>
                        완료
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              <Text style={{ marginTop: 8, color: '#333' }}>
                선택한 시간: {fmtDateTime(auctionDate)}
              </Text>

              <View style={styles.modalButtons}>
                <Pressable
                  style={[styles.modalBtn, { backgroundColor: '#ddd' }]}
                  onPress={() => setAuctionModalOpen(false)}
                >
                  <Text style={styles.modalBtnText}>취소</Text>
                </Pressable>
                <Pressable
                  style={[styles.modalBtn, { backgroundColor: ACCENT }]}
                  onPress={() => {
                    setAuctionModalOpen(false);
                    scheduleAuction(auctionDate);
                  }}
                >
                  <Text style={[styles.modalBtnText, { color: '#000' }]}>시작</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Android 숫자 타이핑 시간 입력 모달 */}
        {Platform.OS === 'android' && (
          <Modal
            visible={timeKbOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setTimeKbOpen(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { width: '86%' }]}>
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

                <View style={styles.modalButtons}>
                  <Pressable
                    style={[styles.modalBtn, { backgroundColor: '#ddd' }]}
                    onPress={() => setTimeKbOpen(false)}
                  >
                    <Text style={styles.modalBtnText}>취소</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.modalBtn, { backgroundColor: ACCENT }]}
                    onPress={() => {
                      const h = Math.min(23, Math.max(0, parseInt(timeH || '0', 10)));
                      const mRaw = Math.min(59, Math.max(0, parseInt(timeM || '0', 10)));
                      const merged = new Date(auctionDate);
                      merged.setHours(h, mRaw, 0, 0);
                      setAuctionDate(merged);
                      setTimeKbOpen(false);
                    }}
                  >
                    <Text style={[styles.modalBtnText, { color: '#000' }]}>확인</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
        )}

        {/* === 전체화면 이미지 뷰어 === */}
        <ImageViewing
          images={imageUrls.map((u) => ({ uri: u }))}
          imageIndex={viewerIndex}
          visible={viewerOpen}
          onRequestClose={() => setViewerOpen(false)}
          onImageIndexChange={(i: number) => {
            setViewerIndex(i);
            setCurrentIndex(i);
            scrollToIndex(i, false);
          }}
          presentationStyle="fullScreen"
          animationType="fade"
        />
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: SCREEN_WIDTH, height: 300, backgroundColor: '#f2f2f2' },
  imagePh: { alignItems: 'center', justifyContent: 'center' },
  indicatorWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    alignItems: 'center',
    gap: 6,
  },
  counterText: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.35)',
    color: '#fff',
    fontWeight: '700',
    overflow: 'hidden',
  },
  dotsRow: {
    marginTop: 4,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotActive: { backgroundColor: '#fff' },
  dotInactive: { backgroundColor: 'rgba(255,255,255,0.5)' },

  headerCard: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  // 제목/버튼 줄
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  actionsRow: { marginLeft: 'auto', flexDirection: 'row', gap: 8, alignItems: 'center' },
  actionChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#f4f4f4', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 999,
    borderWidth: 1, borderColor: '#e9e9e9',
  },
  actionText: { fontSize: 12, fontWeight: '700', color: '#111' },

  // 즐겨찾기 버튼(작게)
  favBtn: { paddingVertical: 2, paddingHorizontal: 6 },

  title: { flexShrink: 1, fontSize: 20, fontWeight: '700', color: '#000', maxWidth: '60%' },
  price: { marginTop: 6, fontSize: 18, fontWeight: '700' },
  card: {
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  tabsRow: { flexDirection: 'row', alignItems: 'flex-end' },
  tabBtn: { flex: 1, alignItems: 'center' },
  tabText: { fontSize: 14, fontWeight: '700', paddingVertical: 8 },
  tabActive: { color: '#000' },
  tabInactive: { color: '#bbb' },
  underline: { width: '100%', height: 2, borderRadius: 1 },
  infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  infoKey: { width: 88, color: '#777', fontSize: 14 },
  infoVal: { flex: 1, color: '#111', fontSize: 15, fontWeight: '600' },
  descBlock: {
    marginTop: 12,
    backgroundColor: '#f6f6f6',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  descLabel: { fontSize: 13, color: '#666', marginBottom: 6, fontWeight: '700' },
  descText: { color: '#222', lineHeight: 20 },
  reviewEmpty: { color: '#999' },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 50,
    paddingHorizontal: 16,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    gap: 12,
  },
  bottomBtn: { flex: 1, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  accentBtn: { backgroundColor: ACCENT },
  bottomBtnText: { color: '#000', fontWeight: '700', fontSize: 16 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '86%', backgroundColor: '#fff', borderRadius: 14, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#000' },
  modalHelp: { marginTop: 6, color: '#666' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  quickChip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#f0f0f0' },
  quickChipText: { fontWeight: '700', color: '#111' },
  selectRow: { marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  selectLabel: { width: 44, color: '#666' },
  selectValue: { flex: 1, borderWidth: 1, borderColor: '#ccc', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#fff' },
  iosPickerSlot: { marginTop: 8, backgroundColor: '#fafafa', borderRadius: 10, paddingVertical: 6 },
  modalButtons: { marginTop: 14, flexDirection: 'row', gap: 10, justifyContent: 'flex-end' },
  modalBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10 },
  modalBtnText: { fontWeight: '700', color: '#111' },
  kbTitle: { fontSize: 20, fontWeight: '700', color: '#01579b' },
  kbRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  kbField: { alignItems: 'center' },
  kbInput: { minWidth: 70, borderBottomWidth: 2, borderColor: '#ccc', textAlign: 'center', fontSize: 28, paddingVertical: 4 },
  kbLabel: { marginTop: 4, color: '#666' },
  kbColon: { marginHorizontal: 10, fontSize: 28, fontWeight: '700' },
});
