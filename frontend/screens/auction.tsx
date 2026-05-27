// screens/auction.tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

const SERVER = 'http://localhost:5000';
const ACCENT = '#2ede6e';

type RouteParams = { productId: number; refreshKey?: number };

type ProductLite = {
  product_id: number;
  title: string;
  price: number;
  image?: string | null;
  created_at?: string;
  seller_id?: string;
  chatroom_id?: number;
};

type Bid = {
  id: number;
  bidder: string;
  price: number;
  created_at: string;
};

const SKEY = (pid: number) => `auctionSchedule:${pid}`;

export default function AuctionScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { productId, refreshKey } = (route.params || {}) as RouteParams;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [meNick, setMeNick] = useState('');
  const [product, setProduct] = useState<ProductLite | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);

  // === ADDED: 현재 입찰 목록 스냅샷 저장용 ref (변경 감지에 사용) ===
  const bidsSnapRef = useRef<Bid[]>([]);
  useEffect(() => { bidsSnapRef.current = bids; }, [bids]);

  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endedRef = useRef(false);

  const [scheduledEndAt, setScheduledEndAt] = useState<number | null>(null);

  // 서버 스케줄(시작/종료)
  const [serverStart, setServerStart] = useState<number | null>(null);
  const [serverEnd, setServerEnd] = useState<number | null>(null);

  // 🔔 웹 알림 유틸 (PC 브라우저)
  const webNotify = useCallback(
    (title: string, body?: string, onClick?: () => void) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') {
        Alert.alert(title, body);
        return;
      }
      const NotificationCtor: any =
        (window as any).Notification && typeof (window as any).Notification === 'function'
          ? (window as any).Notification
          : null;

      const show = () => {
        try {
          const n = new NotificationCtor(title, { body, icon: imageUri });
          if (onClick) {
            n.onclick = () => {
              try { window.focus?.(); } catch {}
              onClick();
              n.close?.();
            };
          }
        } catch {
          window.alert?.(body ? `${title}\n\n${body}` : title);
          onClick?.();
        }
      };

      if (!NotificationCtor) {
        window.alert?.(body ? `${title}\n\n${body}` : title);
        onClick?.();
        return;
      }
      const perm = NotificationCtor.permission;
      if (perm === 'granted') show();
      else if (perm === 'default') {
        NotificationCtor.requestPermission().then((p: string) => (p === 'granted' ? show() : window.alert?.(body ? `${title}\n\n${body}` : title)));
      } else {
        window.alert?.(body ? `${title}\n\n${body}` : title);
        onClick?.();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    (async () => {
      const nick =
        (await AsyncStorage.getItem('nickname')) ||
        (await AsyncStorage.getItem('userNickname')) ||
        (await AsyncStorage.getItem('id')) ||
        '';
      setMeNick(nick);
    })();
  }, []);

  const imageUri = useMemo(() => {
    const uri = product?.image;
    if (!uri) return undefined;
    return String(uri).startsWith('http') ? uri : `${SERVER}${uri}`;
  }, [product?.image]);

  const formatTime = (d: Date) => {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}/${dd} ${hh}:${mi}`;
  };

  const maskNick = (s: string) => {
    if (!s) return '';
    if (s.length <= 1) return `${s}***`;
    return s[0] + '***';
  };

  // ✅ 서버가 돌려주는 날짜 문자열을 안전하게 ms로 변환
  const parseServerDT = (v: any): number | null => {
    if (!v) return null;
    // JS Date 객체로 올 수도 있고, 문자열로 올 수도 있음
    if (v instanceof Date) return v.getTime();

    const s = String(v);
    // ISO 형태라면 그대로 파싱 (Z 포함 시 UTC 인식)
    if (s.includes('T')) {
      const t = Date.parse(s);
      return isNaN(t) ? null : t;
    }
    // MySQL DATETIME 'YYYY-MM-DD HH:mm:ss' → 로컬로 해석
    const t = Date.parse(s.replace(' ', 'T'));
    return isNaN(t) ? null : t;
  };

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);

      const pr = await axios.get(`${SERVER}/products/detail/${productId}`);
      if (pr?.data?.product) {
        const p = pr.data.product;
        setProduct({
          product_id: p.product_id,
          title: p.title,
          price: Number(p.price) || 0,
          image: p.image,
          created_at: p.created_at,
          seller_id: p.seller_id,
          chatroom_id: p.chatroom_id,
        });
        nav.setOptions?.({ title: p.title });
      }

      const br = await axios.get(`${SERVER}/auction/bids`, { params: { productId } });
      const list: Bid[] = Array.isArray(br?.data?.bids) ? br.data.bids : [];
      list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setBids(list);

      // ✅ 서버 스케줄 1회 동기화
      try {
        const sres = await axios.get(`${SERVER}/auction/schedule`, { params: { productId } });
        const sch = sres?.data?.schedule;
        setServerStart(parseServerDT(sch?.start_at));
        setServerEnd(parseServerDT(sch?.end_at));
      } catch (e) {
        setServerStart(null);
        setServerEnd(null);
      }
    } catch (e) {
      console.warn('[auction] fetchAll failed', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [nav, productId]);

  useEffect(() => {
    fetchAll();
    const un = nav.addListener('focus', fetchAll);
    return un;
  }, [fetchAll, nav, refreshKey]);

  // 시작 시간 표시는 서버 스케줄 우선
  const startTimeText = useMemo(() => {
    if (serverStart) return formatTime(new Date(serverStart));
    const raw = product?.created_at;
    if (!raw) return '-';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw).slice(0, 16);
    return formatTime(d);
  }, [serverStart, product?.created_at]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAll();
  }, [fetchAll]);

  const goBid = () => {
    // 서버 스케줄이 있고 아직 시작 전이면 입찰 막기(웹 포함)
    if (serverStart && Date.now() < serverStart) {
      Alert.alert('안내', `경매는 ${formatTime(new Date(serverStart))} 에 시작됩니다.`);
      return;
    }

    if (route.params && (route.params as any).viewOnly) {
      Alert.alert('안내', '판매자는 경매를 조회만 할 수 있습니다.');
      return;
    }
    if (
      meNick &&
      product?.seller_id &&
      meNick.trim().toLowerCase() === String(product.seller_id).trim().toLowerCase()
    ) {
      Alert.alert('안내', '판매자는 입찰에 참여할 수 없습니다.');
      return;
    }

    if (!meNick) {
      if (Platform.OS === 'web') window.alert?.('입찰하려면 로그인해주세요.');
      else Alert.alert('안내', '입찰하려면 로그인해주세요.');
      return;
    }
    nav.navigate('Bid', {
      productId,
      basePrice: product?.price ?? 0,
    });
  };

  const renderBid = ({ item }: { item: Bid }) => {
    const d = new Date(item.created_at);
    const when = isNaN(d.getTime()) ? String(item.created_at).slice(0, 16) : formatTime(d);
    return (
      <View style={styles.bidCard}>
        <View style={styles.timePill}>
          <Text style={styles.timePillText}>{when}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bidNick}>닉네임: {maskNick(item.bidder)}</Text>
          <Text style={styles.bidPrice}>제시가격 {item.price.toLocaleString()}원</Text>
        </View>
      </View>
    );
  };

  // 일괄 삭제 실패 시 개별 삭제까지 폴백
  const clearAllBids = useCallback(async () => {
    try {
      let ids: number[] = [];
      try {
        const br = await axios.get(`${SERVER}/auction/bids`, { params: { productId } });
        ids = (Array.isArray(br?.data?.bids) ? br.data.bids : [])
          .map((b: any) => b?.id)
          .filter((x: any) => typeof x === 'number');
      } catch (e) {}

      let bulkOk = false;

      try {
        await axios.delete(`${SERVER}/auction/bids`, {
          data: { productId, product_id: productId },
          headers: { 'Content-Type': 'application/json' },
        });
        bulkOk = true;
      } catch {}

      if (!bulkOk) {
        try {
          await axios.post(`${SERVER}/auction/clear`, { productId, product_id: productId });
          bulkOk = true;
        } catch {}
      }

      if (!bulkOk) {
        try {
          await axios.delete(`${SERVER}/auction/bids/${productId}`);
          bulkOk = true;
        } catch {}
      }

      if (!bulkOk && ids.length) {
        for (const id of ids) {
          let ok = false;
          try { await axios.delete(`${SERVER}/auction/bids/${id}`); ok = true; } catch {}
          if (!ok) { try { await axios.delete(`${SERVER}/auction/bid/${id}`); ok = true; } catch {} }
          if (!ok) { try { await axios.post(`${SERVER}/auction/bids/delete`, { id }); ok = true; } catch {} }
        }
      }
    } finally {
      setBids([]);
    }
  }, [productId]);

  const handleAuctionEnd = useCallback(async () => {
    if (endedRef.current) return;
    endedRef.current = true;

    try {
      const br = await axios.get(`${SERVER}/auction/bids`, { params: { productId } });
      const list: Bid[] = Array.isArray(br?.data?.bids) ? br.data.bids : [];

      const winner = list.reduce<Bid | null>((best, cur) => {
        if (!best) return cur;
        if (cur.price > best.price) return cur;
        if (cur.price === best.price) {
          const t1 = new Date(cur.created_at).getTime();
          const t2 = new Date(best.created_at).getTime();
          return t1 < t2 ? cur : best;
        }
        return best;
      }, null);

      await clearAllBids();

      if (winner && meNick && winner.bidder === meNick) {
        const sellerNick = product?.seller_id || '';
        const rid = product?.chatroom_id;

        const goChat = () => {
          nav.navigate('Chat', {
            viewerRole: 'buyer',
            roomId: rid,
            productId,
            sellerId: sellerNick,
            meId: meNick,
            title: product?.title || '',
            price: product?.price || 0,
            image: imageUri,
          });
        };

        if (Platform.OS === 'web') {
          webNotify('경매 종료', '축하합니다! 낙찰되었습니다. 판매자와 채팅으로 이동합니다.', goChat);
          setTimeout(goChat, 100); // 알림 무시해도 즉시 이동
        } else {
          Alert.alert('축하합니다. 낙찰되었습니다', '판매자와 채팅을 시작합니다.', [{ text: '확인', onPress: goChat }]);
        }
      }
    } catch (e) {
      console.warn('[auction] handleAuctionEnd failed', e);
    }
  }, [clearAllBids, imageUri, meNick, nav, product?.chatroom_id, product?.price, product?.seller_id, product?.title, productId, webNotify]);

  // 서버 스케줄 기반 타이머 + 즉시 판정
  useEffect(() => {
    let active = true;

    const setup = async () => {
      try {
        // 서버 스케줄 최초 로드
        try {
          const sres = await axios.get(`${SERVER}/auction/schedule`, { params: { productId } });
          const sch = sres?.data?.schedule;
          const st = parseServerDT(sch?.start_at);
          const ed = parseServerDT(sch?.end_at);
          setServerStart(st);
          setServerEnd(ed);
        } catch (e) {
          setServerStart(null);
          setServerEnd(null);
        }

        // 로컬 예약(판매자 기기)도 병행 참고
        let endCandidate: number | null = null;
        try {
          const raw = await AsyncStorage.getItem(SKEY(productId));
          const parsed = raw ? (JSON.parse(raw) as { start: number; end: number }) : null;
          endCandidate = parsed?.end || null;
        } catch {}

        const end = (serverEnd ?? endCandidate) || null;
        if (!active) return;

        setScheduledEndAt(end);

        if (endTimerRef.current) {
          clearTimeout(endTimerRef.current);
          endTimerRef.current = null;
        }

        if (end && Date.now() < end) {
          endTimerRef.current = setTimeout(() => handleAuctionEnd(), end - Date.now());
        } else if (end && Date.now() >= end) {
          handleAuctionEnd();
        }
      } catch {}
    };

    setup();
    const un = nav.addListener('focus', setup);
    return () => {
      active = false;
      un && un();
      if (endTimerRef.current) {
        clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
      }
    };
  }, [handleAuctionEnd, nav, productId, serverEnd]);

  // ✅ 웹 전용: 4초 폴링으로 종료 시각 도달 감지 (타이머 지연 대비)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let stop = false;

    const tick = async () => {
      if (stop || endedRef.current) return;
      try {
        const sres = await axios.get(`${SERVER}/auction/schedule`, { params: { productId } });
        const sch = sres?.data?.schedule;
        const st = parseServerDT(sch?.start_at);
        const ed = parseServerDT(sch?.end_at);
        if (st !== null) setServerStart(st);
        if (ed !== null) setServerEnd(ed);

        if (ed && Date.now() >= ed && !endedRef.current) {
          // 즉시 종료 처리
          await handleAuctionEnd();
          return;
        }
      } catch {}
    };

    const iv = setInterval(tick, 4000);
    // 즉시 한 번 체크
    tick();

    return () => {
      stop = true;
      clearInterval(iv);
    };
  }, [handleAuctionEnd, productId]);

  // === ADDED: 플랫폼 공통 - 입찰 목록 폴링(2초) : 새로고침 없이 자동 갱신 ===
  useEffect(() => {
    let stop = false;

    const fetchBidsLight = async () => {
      try {
        const br = await axios.get(`${SERVER}/auction/bids`, { params: { productId } });
        const fresh: Bid[] = Array.isArray(br?.data?.bids) ? br.data.bids : [];
        // 최신순 정렬(서버 정렬과 무관하게 안전하게 보정)
        fresh.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        // 변경 감지: 길이 / 최상단 id / 최고가 중 하나라도 달라지면 갱신
        const prev = bidsSnapRef.current || [];
        const changed =
          prev.length !== fresh.length ||
          (prev[0]?.id !== fresh[0]?.id) ||
          (Math.max(...prev.map(x => x.price), 0) !== Math.max(...fresh.map(x => x.price), 0));

        if (changed) setBids(fresh);
      } catch {
        // 폴링 실패는 조용히 무시 (네트워크 일시 에러 대비)
      }
    };

    const iv = setInterval(() => { if (!stop && !endedRef.current) fetchBidsLight(); }, 2000);
    fetchBidsLight(); // 즉시 1회

    return () => { stop = true; clearInterval(iv); };
  }, [productId]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const notStarted = serverStart ? Date.now() < serverStart : false;
  const endedByServer = serverEnd ? Date.now() >= serverEnd : false;

  return (
    <View style={{ flex: 1, backgroundColor: '#efefef' }}>
      <View style={styles.headBar}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.headThumb} />
        ) : (
          <View style={[styles.headThumb, { backgroundColor: '#e5e5e5' }]} />
        )}
        <View style={styles.headTitlePill}>
          <Text style={styles.headTitle} numberOfLines={1}>
            {product?.title || '상품'}
          </Text>
        </View>
      </View>
      <Text style={styles.startAt}>경매 시작시간: {startTimeText}</Text>

      {notStarted && (
        <View style={{ backgroundColor: '#fff8e1', padding: 10, marginHorizontal: 12, borderRadius: 8, marginTop: 6 }}>
          <Text style={{ color: '#8d6e63' }}>
            경매는 {formatTime(new Date(serverStart!))} 에 시작됩니다.
          </Text>
        </View>
      )}
      {endedByServer && (
        <View style={{ backgroundColor: '#ffebee', padding: 10, marginHorizontal: 12, borderRadius: 8, marginTop: 6 }}>
          <Text style={{ color: '#c62828' }}>경매가 종료되었습니다.</Text>
        </View>
      )}

      <FlatList
        data={bids}
        keyExtractor={(it) => String(it.id)}
        renderItem={renderBid}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        contentContainerStyle={{ padding: 12, paddingBottom: 110 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={{ padding: 20, alignItems: 'center' }}>
            <Text style={{ color: '#888' }}>아직 입찰이 없습니다.</Text>
          </View>
        }
      />

      <View style={styles.bottom}>
        <TouchableOpacity
          style={[styles.bidBtn, notStarted || endedByServer ? { opacity: 0.5 } : null]}
          onPress={goBid}
          activeOpacity={0.85}
          disabled={notStarted || endedByServer}
        >
          <Text style={styles.bidBtnText}>입 찰</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  headBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#cfcfcf',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headThumb: { width: 28, height: 28, borderRadius: 14, marginRight: 8, backgroundColor: '#ddd' },
  headTitlePill: {
    flex: 1,
    backgroundColor: '#7b7b7b',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  headTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },

  startAt: { fontSize: 12, color: '#666', paddingHorizontal: 12, paddingVertical: 6 },

  bidCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#a4f7a4',
    borderRadius: 10,
    padding: 10,
    shadowColor: '#000',
    shadowOpacity: 0.07,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  timePill: {
    backgroundColor: '#96eba0',
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginRight: 10,
    minWidth: 84,
    alignItems: 'center',
  },
  timePillText: { color: '#0b5723', fontSize: 12, fontWeight: '700' },

  bidNick: { color: '#0b5723', fontWeight: '700' },
  bidPrice: { color: '#0b5723', marginTop: 2 },

  bottom: { position: 'absolute', left: 0, right: 0, bottom: 30, alignItems: 'center', justifyContent: 'center' },
  bidBtn: { width: '88%', height: 46, borderRadius: 10, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  bidBtnText: { fontSize: 16, color: '#000', fontWeight: '700', letterSpacing: 1 },
});
