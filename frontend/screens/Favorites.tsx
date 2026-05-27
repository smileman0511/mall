// path: screens/Favorites.tsx
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { FavoriteItem, getFavorites, toggleFavorite } from '../utils/favorites';

// 서버 베이스 URL (chat.tsx와 동일하게 유지)
const SERVER = 'http://localhost:5000';

/** URL 절대화/보정 */
const normalizeImageUrl = (raw?: string | null) => {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';

  // 절대 URL(file/http/https) → 그대로 사용
  if (/^(https?:|file:)\/\//i.test(s)) {
    try {
      const u = new URL(s);
      // 만약 다른 호스트로부터 '/uploads'만 붙은 http URL이 오면 서버 호스트로 보정
      if (u.protocol.startsWith('http') && u.pathname.startsWith('/uploads')) {
        const base = new URL(SERVER);
        return `${base.origin}${u.pathname}${u.search || ''}`;
      }
    } catch {}
    return s;
  }

  // //xxxx → http: 보정
  if (s.startsWith('//')) return `http:${s}`;

  // 상대경로나 파일명만 온 경우 → SERVER 기준 절대화
  const base = SERVER.replace(/\/+$/, '');
  let path = s.replace(/^\/+|^\\+/, '').replace(/\\/g, '/');

  // 파일명만 내려올 수 있으니 /uploads prefix 보정
  if (!path.includes('/')) path = `uploads/${path}`;

  return `${base}/${path}`;
};

/** 간단한 캐시 무효화 쿼리 부착 */
const withCacheBuster = (url: string) => {
  if (!url) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}t=${Date.now()}`;
};

export default function FavoritesScreen() {
  const navigation = useNavigation<any>();
  const [items, setItems] = useState<FavoriteItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    const favs = await getFavorites();
    // 이미지 URL 정규화 + 캐시 버스팅
    const normalized = favs.map((f) => ({
      ...f,
      image: withCacheBuster(normalizeImageUrl((f as any).image)), // 안전하게 캐스팅
    })) as FavoriteItem[];
    setItems(normalized);
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, []),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const openDetail = (id: number) => {
    const tryRoutes = ['ProductDetailScreen', 'ProductDetail', 'Product_detail'];
    for (const name of tryRoutes) {
      try {
        navigation.navigate(name as never, { id } as never);
        return;
      } catch {}
    }
    Alert.alert('오류', '상품 상세 화면 라우트가 등록되어 있지 않습니다.');
  };

  const renderItem = ({ item }: { item: FavoriteItem }) => {
    const imgUri = (item as any).image ? String((item as any).image) : '';
    const normalizedUri = withCacheBuster(normalizeImageUrl(imgUri));

    return (
      <Pressable style={s.row} onPress={() => openDetail(item.id)}>
        {normalizedUri ? (
          <Image
            source={{ uri: normalizedUri }}
            style={s.thumb}
            // 오류 시 간단한 플레이스홀더로 대체
            onError={() => {
              setItems((prev) =>
                prev.map((it) =>
                  it.id === item.id ? ({ ...it, image: '' } as FavoriteItem) : it,
                ),
              );
            }}
          />
        ) : (
          <View style={[s.thumb, s.thumbPh]}>
            <Text style={{ color: '#999' }}>no</Text>
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={s.price}>
            {isNaN(Number(item.price))
              ? String(item.price)
              : `${Number(item.price).toLocaleString()}원`}
          </Text>
        </View>

        <TouchableOpacity
          style={s.starBtn}
          onPress={async () => {
            await toggleFavorite(item);
            await load(); // 다시 로드하면서 정규화/캐시버스트 반영
          }}
          hitSlop={6}
        >
          <MaterialIcons name="star" size={22} color="#f5a524" />
        </TouchableOpacity>

        <MaterialIcons name="chevron-right" size={24} color="#bbb" />
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <FlatList
        data={items}
        keyExtractor={(it) => String(it.id)}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <View style={s.sep} />}
        ListEmptyComponent={() => (
          <View style={s.empty}>
            <Text style={{ color: '#777' }}>즐겨찾기한 상품이 없습니다.</Text>
          </View>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ padding: 16 }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: '#f2f2f2' },
  thumbPh: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: '#111' },
  price: { marginTop: 2, color: '#333' },
  starBtn: { padding: 6, marginRight: 2 },
  sep: { height: 1, backgroundColor: '#eee' },
  empty: { paddingTop: 60, alignItems: 'center' },
});
