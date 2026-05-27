// screens/signin.tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

type RootStackParamList = { Home: undefined; Signup: undefined; Signin: undefined; Main: undefined; NoticeAdmin: undefined; };

type Props = NativeStackScreenProps<RootStackParamList, 'Signin'>;

const SERVER_URL = 'http://localhost:5000';

export default function SigninScreen({ navigation }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleLogin = async () => {
  if (!email || !password) {
    Alert.alert('입력 오류', '이메일 또는 아이디와 비밀번호를 모두 입력해주세요.');
    return;
  }

  // 관리자 단축키 유지
  if (email === 'admin' && password === 'admin') {
    await AsyncStorage.setItem('userType', 'admin');
    await AsyncStorage.setItem('nickname', '관리자');
    Alert.alert('✅ 관리자 로그인', '관리자 계정으로 로그인되었습니다.');
    navigation.navigate('NoticeAdmin');
    return;
  }

  try {
    // 🔒 정규화: 서버와 동일 규칙(소문자+trim)
    const idOrEmail = email.trim().toLowerCase();
    const pw = password; // 평문 비교(서버 정책과 일치)

    const response = await axios.post(`${SERVER_URL}/auth/login`, {
      email: idOrEmail,
      password: pw,
    });

    if (response.data?.success) {
      const { id, nickname, email: serverEmail, userid } = response.data.user;
      const userId = String(id);

      await AsyncStorage.multiSet([
        ['userId', userId],
        ['@userid', userId],
        ['userType', 'user'],
        ['nickname', nickname || ''],
        ['userNickname', nickname || ''],
        // ⤵️ 선택: 로그인에 쓰인 식별값 저장(다음 화면에서 필요 시)
        ['loginEmail', serverEmail || ''],
        ['loginUserId', userid || ''],
      ]);

      Alert.alert('✅ 로그인 성공', `${nickname}님 환영합니다!`);
      navigation.navigate('Main');
      return;
    }

    // success=false 인 경우
    Alert.alert('❌ 로그인 실패', response.data?.message || '로그인에 실패했습니다.');
  } catch (err: any) {
    // 🧯 axios 에러 메시지 우선 노출
    const status = err?.response?.status;
    const msg =
      err?.response?.data?.message ||
      (status === 401 ? '아이디 또는 비밀번호가 일치하지 않습니다.' : '') ||
      err?.message ||
      '로그인 중 문제가 발생했습니다.';
    Alert.alert(status ? `오류 ${status}` : '오류', msg);
    console.error('[signin] login error:', { status, msg, raw: err?.response?.data });
  }
};

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate('Home')}>
        <Text style={styles.backButtonText}>←</Text>
      </TouchableOpacity>

      <Text style={styles.title}>로그인</Text>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>아이디</Text>
        <TextInput style={styles.input} placeholder="아이디" value={email} onChangeText={setEmail} autoCapitalize="none" placeholderTextColor="#999" />
      </View>
      
      <View style={styles.fieldGroup}>
        <Text style={styles.label}>비밀번호</Text>
        <TextInput style={styles.input} placeholder="비밀번호" value={password} onChangeText={setPassword} secureTextEntry placeholderTextColor="#999" />
      </View>

      <TouchableOpacity style={styles.submitButton} onPress={handleLogin}>
        <Text style={styles.submitButtonText}>로그인</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#ffffff', padding: 30, paddingTop: 80, flexGrow: 1 },
  backButton: { position: 'absolute', top: 40, left: 20 },
  backButtonText: { fontSize: 28, color: '#000' },
  title: { fontSize: 40, fontWeight: 'bold', marginBottom: 40, color: '#000' },
  fieldGroup: { marginBottom: 30 },
  label: { fontSize: 20, fontWeight: 'bold', marginBottom: 10, color: '#000' },
  input: { height: 50, borderWidth: 2, borderColor: '#000', borderRadius: 10, paddingHorizontal: 14, backgroundColor: '#fff' },
  submitButton: { marginTop: 40, backgroundColor: '#2ede6e', borderRadius: 10, paddingVertical: 14, alignItems: 'center', alignSelf: 'center', width: '80%' },
  submitButtonText: { fontSize: 22, fontWeight: '300', color: '#000' },
});