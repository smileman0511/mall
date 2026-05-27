// screens/category.tsx

import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios from 'axios';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { RootStackParamList } from '../App';

const SERVER_URL = 'http://localhost:5000';

type Product = { product_id?: number; title: string; price: number | string; image: string };
type Nav = NativeStackNavigationProp<RootStackParamList, 'Category'>;

/** ✅ 절대주소라도 /uploads면 SERVER_URL로 호스트 강제 통일 */
const normalizeImageUrl = (raw?: string | null) => {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';

  // 절대 URL
  if (/^(https?:|file:)\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (u.pathname.startsWith('/uploads')) {
        const base = new URL(SERVER_URL);
        return `${base.origin}${u.pathname}${u.search || ''}`;
      }
    } catch {}
    return s; // 그 외 절대주소는 그대로
  }

  // // 로 시작하면 http 보정
  if (s.startsWith('//')) return `http:${s}`;

  // 상대경로 → SERVER_URL 붙이기
  const base = SERVER_URL.replace(/\/+$/, '');
  const path = s.replace(/^\/+|^\\+/, '').replace(/\\/g, '/');
  return `${base}/${path}`;
};

export default function CategoryScreen() {
  const route = useRoute();
  const navigation = useNavigation<Nav>();
  const { category } = route.params as { category: string };
  const trimmedCategory = category.trim();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const url = `${SERVER_URL}/products/category/${encodeURIComponent(trimmedCategory)}`;
    axios
      .get(url, { timeout: 8000 })
      .then((res) => {
        const data = Array.isArray(res.data) ? res.data : res.data?.products ?? [];
        if (mounted) setProducts(data);
      })
      .catch((error) => {
        console.error('상품 불러오기 실패:', {
          status: error?.response?.status,
          data: error?.response?.data,
          url,
        });
        Alert.alert('오류', '상품 정보를 불러오지 못했습니다.');
      })
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, [trimmedCategory]);

  const handlePress = (productId: number) => {
    navigation.navigate('ProductDetailScreen', { id: productId });
  };

  const renderItem = ({ item }: { item: Product }) => {
    const img = normalizeImageUrl(item.image);
    const priceNum = Number(item.price);

    return (
      <TouchableOpacity onPress={() => handlePress(item.product_id!)}>
        <View style={styles.itemContainer}>
          <Image
            source={{ uri: img }}
            style={styles.productImage}
            onError={(e) => console.log('[IMG][Category] load error:', img, e.nativeEvent)}
          />
          <View style={styles.textContainer}>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.price}>
              {isNaN(priceNum) ? String(item.price) : `${priceNum.toLocaleString()}원`}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* 커스텀 헤더 */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.canGoBack() && navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="뒤로가기"
        >
          <Text style={styles.backArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{trimmedCategory} 카테고리</Text>
        <View style={{ width: 32 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#4CAF50" />
        </View>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(it, idx) => (it.product_id ? String(it.product_id) : String(idx))}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#eee' },

  /* ===== Header ===== */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 40,
    paddingBottom: 12,
    backgroundColor: '#eee',
  },
  backBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  backArrow: { fontSize: 22, fontWeight: '700', color: '#111' },
  headerTitle: {
    flex: 1,
    textAlign: 'left',
    marginLeft: 6,
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },

  /* ===== List ===== */
  list: { padding: 10, paddingBottom: 20 },
  itemContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    marginBottom: 10,
    borderRadius: 10,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  productImage: { width: 100, height: 100, backgroundColor: '#ddd' },
  textContainer: { flex: 1, padding: 10, justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '500', color: '#000' },
  price: { marginTop: 5, fontSize: 14, color: '#888' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
