import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useRoute } from '@react-navigation/native';
import axios from 'axios';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const SERVER = 'http://localhost:5000';
const ACCENT = '#2ede6e';

// Auction에서 가격을 같이 넘겨받아 실패 시에도 안전하게 표시
type RouteParams = { productId: number; basePrice?: number };

export default function BidScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { productId, basePrice } = (route.params || {}) as RouteParams;

  const [loading, setLoading] = useState(true);
  const [meNick, setMeNick] = useState('');
  const [price, setPrice] = useState<number>(basePrice ?? 0); // 판매희망가격
  const [highest, setHighest] = useState<number>(0);
  const [bid, setBid] = useState<string>('');

  useEffect(() => {
    (async () => {
      const nick =
        (await AsyncStorage.getItem('nickname')) ||
        (await AsyncStorage.getItem('userNickname')) ||
        (await AsyncStorage.getItem('id')) || '';
      setMeNick(nick);
    })();
  }, []);

  // 상품 가격 + 현재 최고가
  useEffect(() => {
    let alive = true;
    if (!productId) {
      Alert.alert('잘못된 접근', '상품 정보가 없습니다.', [{ text: '확인', onPress: () => nav.goBack() }]);
      return;
    }

    (async () => {
      try {
        setLoading(true);

        // 가격: 파라미터가 없을 때만 서버에서 보충 조회
        if (basePrice == null) {
          try {
            const pr = await axios.get(`${SERVER}/products/detail/${productId}`);
            const p = pr?.data?.product;
            if (alive) setPrice(Number(p?.price) || 0);
          } catch (e) {
            console.warn('[bid] product fetch failed', e);
          }
        }

        // 현재 최고가 조회 (실패해도 경고창은 띄우지 않음)
        try {
          const br = await axios.get(`${SERVER}/auction/bids`, { params: { productId } });
          const bids = Array.isArray(br?.data?.bids) ? br.data.bids : [];
          const max = bids.reduce((m: number, x: any) => Math.max(m, Number(x?.price) || 0), 0);
          if (alive) setHighest(max);
        } catch (e) {
          console.warn('[bid] bids fetch failed', e);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => { alive = false; };
  }, [productId, basePrice, nav]);

  const minBid = useMemo(() => Math.floor(price * 0.7), [price]);

  const valid = useMemo(() => {
    const n = Number(bid.replace(/[^0-9]/g, ''));
    if (!n) return false;
    return n >= minBid && n > highest;
  }, [bid, minBid, highest]);

  const submit = async () => {
    Keyboard.dismiss();

    if (!meNick) {
      Alert.alert('로그인 필요', '입찰하려면 로그인해 주세요.');
      return;
    }
    const n = Number(bid.replace(/[^0-9]/g, ''));
    if (!n || n < minBid) {
      Alert.alert('입찰가 확인', `최소 입찰가 이상으로 입력해주세요.\n최소 입찰가: ${minBid.toLocaleString()}원`);
      return;
    }
    if (n <= highest) {
      Alert.alert('입찰가 확인', `현재 최고입찰가보다 큰 금액을 입력해주세요.\n현재 최고: ${highest.toLocaleString()}원`);
      return;
    }

    try {
      const r = await axios.post(`${SERVER}/auction/bid`, {
        productId,
        bidder: meNick,
        price: n,
      });

      if (r?.data?.success === false) {
        Alert.alert('입찰 실패', r.data.message || '입찰에 실패했습니다.');
        return;
      }

      // ✅ Auction으로 돌아가면서 refreshKey 전달 → 경매화면이 이 값 변화를 감지해 재요청
      nav.navigate({
        name: 'Auction',
        params: { productId, refreshKey: Date.now() },
        merge: true,
      });
    } catch (e: any) {
      Alert.alert('입찰 실패', e?.response?.data?.message || '네트워크 오류가 발생했습니다.');
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={styles.topBar}>
        <Text style={styles.topBarText}>입찰하기</Text>
      </View>
      <View style={styles.divider} />

      <View style={{ padding: 18 }}>
        <View style={styles.row}>
          <Text style={styles.label}>판매희망가격</Text>
          <Text style={styles.value}>{price.toLocaleString()}</Text>
        </View>

        <View style={[styles.row, { marginTop: 18 }]}>
          <Text style={styles.label}>최소입찰가격</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.value}>{minBid.toLocaleString()}</Text>
            <View style={styles.badge}><Text style={styles.badgeText}>70%</Text></View>
          </View>
        </View>

        <View style={{ marginTop: 24 }}>
          <Text style={styles.small}>현재 최고입찰가</Text>
          <View style={styles.readonlyBox}>
            <Text style={styles.readonlyText}>{highest.toLocaleString()}</Text>
          </View>
        </View>

        <View style={{ marginTop: 22 }}>
          <Text style={styles.small}>입찰가</Text>
          <TextInput
            value={bid}
            onChangeText={(t) => setBid(t.replace(/[^0-9]/g, ''))}
            keyboardType="numeric"
            placeholder="숫자만 입력"
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.bottom}>
        <TouchableOpacity
          style={[styles.submitBtn, { opacity: valid ? 1 : 0.6 }]}
          disabled={!valid}
          onPress={submit}
          activeOpacity={0.85}
        >
          <Text style={styles.submitText}>입찰등록</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#efefef' },
  topBarText: { color: '#111', fontSize: 16, fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#000', opacity: 0.25 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#222', fontSize: 14 },
  value: { color: '#000', fontSize: 16, fontWeight: '800' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: '#111', backgroundColor: '#fff' },
  badgeText: { fontSize: 12, fontWeight: '700', color: '#111' },
  small: { color: '#222', marginBottom: 6 },
  readonlyBox: { height: 40, borderRadius: 8, backgroundColor: '#bff5c9', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  readonlyText: { color: '#0b5723', fontSize: 16, fontWeight: '700' },
  input: { height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#ddd', paddingHorizontal: 12, backgroundColor: '#f7fff9', color: '#000' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 24, alignItems: 'center' },
  submitBtn: { width: '86%', height: 46, borderRadius: 10, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#000', fontSize: 16, fontWeight: '800', letterSpacing: 1 },
});
