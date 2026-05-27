// screens/product_search.tsx
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios from 'axios';
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Dimensions,
    Image,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { RootStackParamList } from '../App';

const SERVER_URL = 'http://localhost:5000';
const screenWidth = Dimensions.get('window').width;

type Nav = NativeStackNavigationProp<RootStackParamList, 'Product_search'>;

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
    return s; // 그 외 절대주소는 그대로 사용
  }

  // // 로 시작하면 http 보정
  if (s.startsWith('//')) return `http:${s}`;

  // 상대경로 → SERVER_URL 붙이기
  const base = SERVER_URL.replace(/\/+$/, '');
  const path = s.replace(/^\/+|^\\+/, '').replace(/\\/g, '/');
  return `${base}/${path}`;
};

export default function ProductSearchScreen({ route }: any) {
  const { keyword } = route.params;
  const navigation = useNavigation<Nav>();
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const res = await axios.get(
          `${SERVER_URL}/products/search?keyword=${encodeURIComponent(keyword)}`
        );
        setProducts(Array.isArray(res.data) ? res.data : []);
      } catch (err) {
        console.error('상품 검색 실패:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchProducts();
  }, [keyword]);

  const handlePress = (id: number) => {
    navigation.navigate('ProductDetailScreen', { id });
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#2ede6e" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={styles.logoText}>
          <Text style={styles.logoGreen}>Mall</Text>
          <Text style={styles.logoBlack}> 살려고</Text>
        </Text>
      </View>

      {products.length === 0 ? (
        <Text style={styles.emptyMessage}>존재하지 않는 상품입니다.</Text>
      ) : (
        products.map((product) => {
          const img = normalizeImageUrl(product.image);
          const priceNum = Number(product.price);

          return (
            <TouchableOpacity
              key={product.product_id}
              style={styles.card}
              onPress={() => handlePress(product.product_id)}
              activeOpacity={0.8}
            >
              <Image
                source={{ uri: img }}
                style={styles.productImage}
                onError={(e) => console.log('[IMG][Search] load error:', img, e.nativeEvent)}
              />
              <View style={styles.productInfo}>
                <Text style={styles.title} numberOfLines={1}>
                  {product.title}
                </Text>
                <Text style={styles.price}>
                  {isNaN(priceNum) ? String(product.price) : `${priceNum.toLocaleString()}원`}
                </Text>
                <Text style={styles.description} numberOfLines={2}>
                  {product.description}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 40,
    paddingBottom: 20,
    backgroundColor: '#eee',
  },
  header: {
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  logoText: {
    fontSize: 28,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  logoGreen: { color: '#2ede6e' },
  logoBlack: { color: '#000' },
  emptyMessage: {
    fontSize: 16,
    color: '#999',
    textAlign: 'center',
    marginTop: 40,
  },
  card: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 10,
    marginBottom: 15,
    alignItems: 'center',
    width: '100%',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  productImage: {
    width: screenWidth * 0.2,
    height: screenWidth * 0.2,
    borderRadius: 10,
    backgroundColor: '#ccc',
    marginRight: 12,
  },
  productInfo: { flex: 1 },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
    color: '#000',
  },
  price: { fontSize: 14, color: '#555', marginBottom: 2 },
  description: { fontSize: 12, color: '#999' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
