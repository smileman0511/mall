// screens/Home.tsx
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

// ✅ 내비게이션 타입 정의
export type RootStackParamList = {
  Home: undefined;
  Signup: undefined;
  Signin: undefined;
  Search_id: undefined;
  Search_pw: undefined;
};

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export default function HomeScreen({ navigation }: Props) {
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isConnected, setIsConnected] = useState<boolean | null>(null);

  useEffect(() => {
    // 💡 크롬 브라우저 환경이므로 localhost:5000과 확실하게 검증된 /notices 경로를 찌릅니다.
    fetch('http://localhost:5000/notices') 
      .then((response) => response.json())
      .then((data) => {
        setServerMessage(data.message);
        setIsConnected(true);
        setLoading(false);
      })
      .catch((error) => {
        console.error('API 요청 오류:', error);
        setServerMessage('❌ 서버 연결 실패');
        setIsConnected(false);
        setLoading(false);
      });
  }, []);

  return (
    <View style={styles.container}>
      {loading ? (
        <ActivityIndicator size="large" color="#2ecc71" />
      ) : (
        <Text style={isConnected ? styles.successMessage : styles.errorMessage}>
          {serverMessage}
        </Text>
      )}

      {/* ✅ 로고: 길면 자동으로 축소되며 좌우 여백을 확보 */}
      <View style={styles.logoWrap}>
        <Text
          style={styles.logoText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          <Text style={styles.logoGreen}>M</Text>
          <Text style={styles.logoBlack}>all 살려고</Text>
        </Text>
      </View>

      <Text style={styles.subText}>건국대 학생들을 위한 중고거래 플랫폼</Text>

      <TouchableOpacity
        style={styles.loginButton}
        onPress={() => navigation.navigate('Signin')}
      >
        <Text style={styles.loginText}>로그인</Text>
      </TouchableOpacity>

      <View style={styles.linkContainer}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
          <TouchableOpacity onPress={() => navigation.navigate('Search_id')}>
            <Text style={styles.linkSignup}>아이디 찾기</Text>
          </TouchableOpacity>
          <Text style={styles.linkText}> | </Text>
          <TouchableOpacity onPress={() => navigation.navigate('Search_pw')}>
            <Text style={styles.linkSignup}>비밀번호 찾기</Text>
          </TouchableOpacity>
          <Text style={styles.linkText}> | </Text>
          <TouchableOpacity onPress={() => navigation.navigate('Signup')}>
            <Text style={styles.linkSignup}>회원가입</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  successMessage: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#28a745',
    marginBottom: 20,
  },
  errorMessage: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#e74c3c',
    marginBottom: 20,
  },

  // ✅ 로고 래퍼: 좌우 여백과 최대 너비를 주어 오른쪽 잘림 방지
  logoWrap: {
    alignSelf: 'stretch',
    paddingHorizontal: 24, // 좌우 여백
    marginBottom: 10,
    maxWidth: 600, // 태블릿/웹에서 너무 넓어지지 않게
  },
  logoText: {
    fontSize: 48,
    fontWeight: '900',
    fontStyle: 'italic',
    textAlign: 'center',    // 가운데 정렬로 균형
    includeFontPadding: false,
  },
  logoGreen: {
    color: '#418538',
  },
  logoBlack: {
    color: '#000',
  },

  subText: {
    fontSize: 16,
    fontWeight: 'bold',
    fontStyle: 'italic',
    color: '#727272',
    marginBottom: 40,
    textAlign: 'center',
    paddingHorizontal: 12, // 작은 화면에서 살짝 여백
  },

  loginButton: {
    backgroundColor: '#2ecc71',
    paddingVertical: 20,
    paddingHorizontal: 80,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
    marginBottom: 20,
  },
  loginText: {
    fontSize: 24,
    fontWeight: '300',
    color: '#fff',
  },

  linkContainer: {
    marginBottom: 15,
    paddingHorizontal: 12,
  },
  linkText: {
    fontSize: 14,
    color: '#aaaaaa',
    fontWeight: 'bold',
    textAlign: 'center',
  },
  linkSignup: {
    color: '#2ecc71',
    textDecorationLine: 'underline',
    fontWeight: 'bold',
  },
});
