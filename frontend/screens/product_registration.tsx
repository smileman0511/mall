import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { RootStackParamList } from '../App';

type Nav = NativeStackNavigationProp<RootStackParamList, 'product_registration'>;

const SERVER_URL = 'http://localhost:5000';
const categories = ['의류', '전자기기', '주방/생활용품', '음식', '뷰티/미용', '도서/티켓', '가구/인테리어', '원룸', '기타'];

export default function ProductRegistrationScreen() {
  const navigation = useNavigation<Nav>();
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // ⬇️ 경매 여부 (기본: 일반 판매)
  const [isAuction, setIsAuction] = useState<boolean>(false);

  const handleImagePick = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        selectionLimit: 3,
        allowsEditing: false,
        quality: 1,
      });
      if (!result.canceled) setImages(result.assets.map((a) => a.uri));
    } catch (e) {
      console.error(e);
      Alert.alert('이미지 선택 실패', '갤러리에서 이미지를 불러오지 못했습니다.');
    }
  };

  const loadNickname = async (): Promise<string> => {
    const pairs = await AsyncStorage.multiGet(['nickname', 'userNickname']);
    const nick = pairs.map(([, v]) => v).find((v) => !!v && v.trim().length > 0) || '';
    return nick;
  };

  const handleRegister = async () => {
    try {
      setSubmitting(true);
      const nickname = await loadNickname();
      if (!nickname) {
        Alert.alert('로그인 후 이용해주세요.');
        setSubmitting(false);
        return;
      }

      const formData = new FormData();
      formData.append('seller_id', nickname); // ✅ 닉네임 직접 전송
      formData.append('title', productName);
      formData.append('category', category);
      formData.append('description', description);
      formData.append('price', price);
      formData.append('quantity', quantity);

      // ⬇️ 경매 여부 전송 (문자 '1' 또는 '0')
      formData.append('is_auction', isAuction ? '1' : '0');

      images.forEach((uri, idx) => {
        formData.append('images', { uri, type: 'image/jpeg', name: `photo${idx + 1}.jpg` } as any);
      });

      const res = await axios.post(`${SERVER_URL}/products/register`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });

      if (res.data.success) {
        Alert.alert('성공', '상품이 등록되었습니다.');
        navigation.goBack();
      } else {
        Alert.alert('실패', res.data.message || '상품 등록 실패');
      }
    } catch (err) {
      console.error('상품 등록 오류:', err);
      Alert.alert('오류', '상품 등록 중 문제가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={styles.headerBar}>
        <Text style={styles.headerTitle}>상품 등록</Text>
      </View>

      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.cardBox}>
          <Text style={styles.sectionTitle}>상품 정보</Text>

          <TouchableOpacity style={styles.imageBox} onPress={handleImagePick}>
            {images.length > 0 ? (
              <ScrollView horizontal>
                {images.map((uri, idx) => (
                  <Image key={idx} source={{ uri }} style={styles.image} />
                ))}
              </ScrollView>
            ) : (
              <Text style={{ color: '#666' }}>사진 최대 3장 선택</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.label}>상품명</Text>
          <TextInput style={styles.inputLine} value={productName} onChangeText={setProductName} placeholder="예) 무선 이어폰" />

          <Text style={styles.label}>카테고리</Text>
          <TouchableOpacity style={styles.inputLine} onPress={() => setModalVisible(true)}>
            <Text style={{ color: category ? '#000' : '#999' }}>{category || '카테고리 선택'}</Text>
          </TouchableOpacity>

          <Text style={styles.label}>설명</Text>
          <TextInput style={styles.textarea} value={description} onChangeText={setDescription} placeholder="상품 상태/특징을 적어주세요." multiline />

          {/* ⬇️ 설명 아래: 경매 여부 선택 */}
          <Text style={styles.label}>경매 여부</Text>
          <View style={styles.segmentRow}>
            <TouchableOpacity
              style={[styles.segmentBtn, isAuction ? styles.segmentActive : styles.segmentInactive]}
              onPress={() => setIsAuction(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, isAuction ? styles.segmentTextActive : styles.segmentTextInactive]}>경매</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, !isAuction ? styles.segmentActive : styles.segmentInactive]}
              onPress={() => setIsAuction(false)}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, !isAuction ? styles.segmentTextActive : styles.segmentTextInactive]}>일반 판매</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>가격</Text>
          <TextInput style={styles.inputLine} value={price} onChangeText={setPrice} keyboardType="numeric" placeholder="예) 30000" />

          <Text style={styles.label}>수량</Text>
          <TextInput style={styles.inputLine} value={quantity} onChangeText={setQuantity} keyboardType="numeric" placeholder="예) 1" />
        </View>

        <TouchableOpacity style={styles.submitBtn} onPress={handleRegister} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>등록 완료</Text>}
        </TouchableOpacity>
      </ScrollView>

      {/* 카테고리 선택 모달 */}
      <Modal visible={modalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View className="modalContent" style={styles.modalContent}>
            {categories.map((cat) => (
              <Pressable key={cat} onPress={() => { setCategory(cat); setModalVisible(false); }}>
                <Text style={styles.modalItem}>{cat}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setModalVisible(false)}>
              <Text style={styles.cancelBtn}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const ACCENT = '#00d264';

const styles = StyleSheet.create({
  container: { backgroundColor: '#fff', padding: 20, paddingTop: 60, flexGrow: 1 },
  headerBar: { paddingTop: 50, paddingBottom: 15, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#ddd', backgroundColor: '#fff' },
  headerTitle: { fontSize: 18, fontWeight: 'bold' },
  cardBox: { backgroundColor: '#eee', padding: 20, borderRadius: 10, marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 10, color: '#000' },
  imageBox: { backgroundColor: '#ddd', alignItems: 'center', justifyContent: 'center', marginBottom: 20, height: 140, borderRadius: 10 },
  image: { width: 100, height: 100, marginHorizontal: 5, borderRadius: 8, backgroundColor: '#ccc' },
  label: { fontSize: 14, marginBottom: 6, fontWeight: '500', color: '#000' },
  inputLine: { borderBottomWidth: 1, borderColor: '#000', marginBottom: 18, paddingVertical: 6 },
  textarea: { borderWidth: 1, borderColor: '#000', padding: 10, height: 100, borderRadius: 6, marginBottom: 12, backgroundColor: '#fff' },

  // ⬇️ 경매 여부 토글
  segmentRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  segmentBtn: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  segmentActive: { backgroundColor: '#e8fff1', borderColor: ACCENT },
  segmentInactive: { backgroundColor: '#f6f6f6', borderColor: '#ddd' },
  segmentText: { fontWeight: '700' },
  segmentTextActive: { color: '#0a0' },
  segmentTextInactive: { color: '#777' },

  submitBtn: { backgroundColor: ACCENT, padding: 15, alignItems: 'center', borderRadius: 10, alignSelf: 'center', width: '90%' },
  submitText: { color: '#fff', fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', zIndex: 10 },
  modalContent: { backgroundColor: '#fff', padding: 20, borderRadius: 10, width: '80%', elevation: 10 },
  modalItem: { fontSize: 18, padding: 10, color: '#000' },
  cancelBtn: { textAlign: 'center', padding: 10, color: 'red', fontWeight: 'bold' },
});
