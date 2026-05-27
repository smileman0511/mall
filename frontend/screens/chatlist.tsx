// screens/chatlist.tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import axios from 'axios';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

// ✅ Home과 동일한 서버로 통일
const SERVER = 'http://localhost:5000';

type MyRoom = {
  chatroom_id: number;
  product_id: string | number;
  seller_id: string;
  buyer_id: string;
  last_message?: string | null;
  last_time?: string | null;
};

type ProductLite = {
  product_id: number;
  title: string;
  price?: number;
  image?: string | null;
  seller_id?: string;
};

/** ✅ 절대주소라도 /uploads면 SERVER 호스트로 강제 통일 */
const normalizeImageUrl = (raw?: string | null) => {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';

  // 절대 URL 처리
  if (/^(https?:|file:)\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (u.pathname.startsWith('/uploads')) {
        const base = new URL(SERVER);
        return `${base.origin}${u.pathname}${u.search || ''}`;
      }
    } catch {}
    return s; // 그 외 절대주소는 그대로 사용
  }

  // // 로 시작하면 http 보정
  if (s.startsWith('//')) return `http:${s}`;

  // 상대경로 → SERVER 붙이기
  const base = SERVER.replace(/\/+$/, '');
  const path = s.replace(/^\/+|^\\+/, '').replace(/\\/g, '/');
  return `${base}/${path}`;
};

export default function ChatListScreen() {
  const navigation = useNavigation<any>();

  const [meNick, setMeNick] = useState<string>('');
  const [meUserId, setMeUserId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rooms, setRooms] = useState<MyRoom[]>([]);
  const [pmap, setPmap] = useState<Record<number, ProductLite>>({});

  // 로그인 정보 로드
  useEffect(() => {
    (async () => {
      const nick =
        (await AsyncStorage.getItem('nickname')) ||
        (await AsyncStorage.getItem('userNickname')) ||
        (await AsyncStorage.getItem('id')) ||
        '';
      setMeNick(nick);

      const uid =
        (await AsyncStorage.getItem('userid')) ||
        (await AsyncStorage.getItem('userId')) ||
        (await AsyncStorage.getItem('user_id')) ||
        '';
      setMeUserId(uid);

      console.log('[chatlist] meNick=', nick, 'meUserId=', uid, 'SERVER=', SERVER);
    })();
  }, []);

  const toPidNum = (pid: MyRoom['product_id']): number | undefined => {
    const m = String(pid ?? '').match(/^\d+/);
    if (!m) return undefined;
    const n = Number(m[0]);
    return isNaN(n) ? undefined : n;
  };

  const fetchProducts = useCallback(async (pids: number[]) => {
    const next: Record<number, ProductLite> = {};
    await Promise.all(
      pids.map(async (pid) => {
        try {
          const r = await axios.get(`${SERVER}/products/detail/${pid}`);
          const p = r?.data?.product;
          if (p) {
            next[pid] = {
              product_id: p.product_id,
              title: p.title,
              price: Number(p.price) || 0,
              image: p.image,
              seller_id: p.seller_id,
            };
          }
        } catch (e) {
          console.warn('[chatlist] product fetch fail', pid, e);
        }
      })
    );
    setPmap((prev) => ({ ...prev, ...next }));
  }, []);

  const fetchRooms = useCallback(async () => {
    if (!meNick && !meUserId) return;
    try {
      const r = await axios.get(`${SERVER}/chat/myRooms`, {
        params: { userNick: meNick, userId: meUserId },
      });
      const list: MyRoom[] = Array.isArray(r.data?.rooms) ? r.data.rooms : (r.data || []);
      console.log('[chatlist] rooms len(before filter)=', list.length);

      // ⬇️ 필터: 내가 판매자인 방 중 '대화 0건'은 숨김
      const filtered = list.filter((room) => {
        const iAmSeller =
          (meNick && room.seller_id === meNick) ||
          (meUserId && room.seller_id === meUserId);
        if (iAmSeller && !room.last_message) return false;
        return true;
      });

      console.log('[chatlist] rooms len(after filter)=', filtered.length);

      const pidSet = new Set<number>();
      filtered.forEach((it) => {
        const n = toPidNum(it.product_id);
        if (typeof n === 'number') pidSet.add(n);
      });
      await fetchProducts(Array.from(pidSet));
      setRooms(filtered);
    } catch (e) {
      console.warn('[chatlist] fetchRooms failed', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchProducts, meNick, meUserId]);

  useEffect(() => {
    if (!meNick && !meUserId) return;
    setLoading(true);
    fetchRooms();
    const un = navigation.addListener('focus', () => fetchRooms());
    return un;
  }, [fetchRooms, meNick, meUserId, navigation]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchRooms();
  }, [fetchRooms]);

  // ✅ 내가 이 방의 참여자인지(판매자/구매자) 확인
  const canDelete = useCallback(
    (room: MyRoom) => {
      const iAmSeller =
        (meNick && room.seller_id === meNick) ||
        (meUserId && room.seller_id === meUserId);
      const iAmBuyer =
        (meNick && room.buyer_id === meNick) ||
        (meUserId && room.buyer_id === meUserId);
      return iAmSeller || iAmBuyer;
    },
    [meNick, meUserId]
  );

  // ✅ 서버에 채팅방 삭제 요청 (DELETE 우선, 실패 시 POST 폴백)
  const deleteRoomApi = useCallback(async (roomId: number) => {
    const me = meNick || meUserId || '';
    try {
      // axios.delete로 body 보내려면 { data } 사용
      await axios.delete(`${SERVER}/chat/room/${roomId}`, { data: { meId: me } });
      return true;
    } catch (e1) {
      try {
        await axios.post(`${SERVER}/chat/delete`, { roomId, meId: me });
        return true;
      } catch (e2) {
        console.warn('[chatlist] deleteRoomApi failed', { e1, e2 });
        return false;
      }
    }
  }, [meNick, meUserId]);

  const onPressDelete = useCallback((room: MyRoom) => {
    if (!canDelete(room)) {
      Alert.alert('삭제 불가', '본인이 참여한 채팅방만 삭제할 수 있어요.');
      return;
    }
    Alert.alert(
      '채팅방 삭제',
      '해당 채팅방을 삭제하시겠어요? (대화 내용이 함께 삭제될 수 있습니다)',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            const ok = await deleteRoomApi(room.chatroom_id);
            if (ok) {
              setRooms(prev => prev.filter(r => r.chatroom_id !== room.chatroom_id));
              Alert.alert('삭제 완료', '채팅방이 삭제되었습니다.');
            } else {
              Alert.alert('삭제 실패', '잠시 후 다시 시도해주세요.');
            }
          }
        }
      ]
    );
  }, [canDelete, deleteRoomApi]);

  const openChat = useCallback(
    (room: MyRoom) => {
      const iAmSeller =
        (meNick && room.seller_id === meNick) ||
        (meUserId && room.seller_id === meUserId);
      if (iAmSeller && !room.last_message) {
        Alert.alert('대화 없음', '구매자가 먼저 메시지를 보내면 채팅에 입장할 수 있어요.');
        return;
      }

      const pidNum = toPidNum(room.product_id);
      const p = pidNum ? pmap[pidNum] : undefined;
      const imageUri = normalizeImageUrl(p?.image ?? undefined); // ✅ 정규화 적용

      const viewerRole: 'seller' | 'buyer' = iAmSeller ? 'seller' : 'buyer';

      navigation.navigate('Chat', {
        viewerRole,
        roomId: room.chatroom_id,
        productId: pidNum,
        sellerId: room.seller_id,
        meId: meNick || meUserId,
        title: p?.title ?? `상품 #${room.product_id}`,
        price: p?.price ?? 0,
        image: imageUri,
      });
    },
    [meNick, meUserId, navigation, pmap]
  );

  const renderItem = ({ item }: { item: MyRoom }) => {
    const pidNum = toPidNum(item.product_id);
    const p = pidNum ? pmap[pidNum] : undefined;
    const imageUri = normalizeImageUrl(p?.image ?? undefined); // ✅ 정규화 적용

    const iAmSeller =
      (meNick && item.seller_id === meNick) ||
      (meUserId && item.seller_id === meUserId);
    const other = iAmSeller ? item.buyer_id : item.seller_id;

    const preview = item.last_message?.trim() || '대화를 시작해 보세요';
    const t = item.last_time ? new Date(item.last_time) : null;
    const when =
      t && !isNaN(t.getTime())
        ? (Math.abs(Date.now() - t.getTime()) < 24 * 3600 * 1000
          ? t.toLocaleTimeString()
          : t.toLocaleDateString())
        : '';

    return (
      <View style={styles.row}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={styles.thumb}
            onError={(e) => console.log('[IMG][ChatList] load error:', imageUri, e.nativeEvent)}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbPh]}>
            <Text style={{ color: '#888', fontSize: 12 }}>IMG</Text>
          </View>
        )}

        <TouchableOpacity style={{ flex: 1, marginLeft: 12 }} activeOpacity={0.8} onPress={() => openChat(item)}>
          <View style={styles.titleRow}>
            <Text numberOfLines={1} style={styles.title}>
              {p?.title ?? `상품 #${item.product_id}`}
            </Text>
            <Text style={styles.time}>{when}</Text>
          </View>
          <Text numberOfLines={1} style={styles.sub}>
            {other} · {preview}
          </Text>
        </TouchableOpacity>

        {/* ✅ 삭제 버튼 (내가 참여한 방에만 표시) */}
        {canDelete(item) && (
          <TouchableOpacity style={styles.deleteBtn} onPress={() => onPressDelete(item)}>
            <Text style={styles.deleteTxt}>삭제</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <FlatList
      data={rooms}
      keyExtractor={(it) => String(it.chatroom_id)}
      renderItem={renderItem}
      ItemSeparatorComponent={() => <View style={styles.sep} />}
      contentContainerStyle={rooms.length ? undefined : styles.emptyWrap}
      ListEmptyComponent={<Text style={styles.empty}>참여한 채팅이 없습니다.</Text>}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#fff',
  },
  sep: { height: 1, backgroundColor: '#eee' },
  thumb: { width: 50, height: 50, borderRadius: 8, backgroundColor: '#f2f2f2' },
  thumbPh: { alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: '#000' },
  time: { marginLeft: 8, fontSize: 11, color: '#888' },
  sub: { marginTop: 4, fontSize: 13, color: '#666' },
  emptyWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { color: '#999' },

  // ✅ 삭제 버튼 스타일
  deleteBtn: {
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e55',
    backgroundColor: '#fff5f5',
  },
  deleteTxt: {
    color: '#e55',
    fontSize: 12,
    fontWeight: '700',
  },
});
