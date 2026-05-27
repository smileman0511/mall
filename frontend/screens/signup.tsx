import { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type RootStackParamList = {
  Home: undefined;
  Signup: undefined;
};

type Props = NativeStackScreenProps<RootStackParamList, 'Signup'>;

type FormFieldKey = 'nickname' | 'email' | 'verification' | 'userid' | 'password';

export default function SignupScreen({ navigation }: Props) {
  const [formData, setFormData] = useState<Record<FormFieldKey, string>>({
    nickname: '',
    email: '',
    verification: '',
    userid: '',
    password: '',
  });

  const formFields = [
    { id: 'nickname', label: '닉네임*', hasButton: false },
    {
      id: 'email',
      label: '건국대 이메일*',
      hasButton: true,
      buttonText: '인증번호 전송',
    },
    {
      id: 'verification',
      label: '인증번호*',
      hasButton: true,
      buttonText: '인증번호 확인',
    },
    {
      id: 'userid',
      label: '아이디*',
      hasButton: true,
      buttonText: '중복확인',
    },
    { id: 'password', label: '비밀번호*', hasButton: false },
  ];

  const handleInputChange = (key: FormFieldKey, value: string) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const sendVerificationCode = async () => {
    if (!formData.email) {
      Alert.alert('이메일을 입력해주세요.');
      return;
    }

    try {
      const response = await axios.post('http://localhost:5000/email/send', {
        email: formData.email,
      });

      if (response.data.success) {
        Alert.alert('인증번호가 이메일로 전송되었습니다.');
      } else {
        Alert.alert('전송 실패', response.data.message);
      }
    } catch (err) {
      console.error(err);
      Alert.alert('에러 발생', '이메일 전송 중 오류가 발생했습니다.');
    }
  };

  const verifyCode = async () => {
    if (!formData.email || !formData.verification) {
      Alert.alert('이메일과 인증번호를 모두 입력해주세요.');
      return;
    }

    try {
      const response = await axios.post('http://localhost:5000/email/verify', {
        email: formData.email,
        code: formData.verification,
      });

      if (response.data.success) {
        Alert.alert('✅ 인증 성공', '인증번호가 확인되었습니다.');
      } else {
        Alert.alert('❌ 인증 실패', response.data.message);
      }
    } catch (error) {
      console.error(error);
      Alert.alert('서버 오류', '인증번호 확인 중 오류가 발생했습니다.');
    }
  };

  const checkUserId = async () => {
    if (!formData.userid) {
      Alert.alert('아이디를 입력해주세요.');
      return;
    }

    try {
      const response = await axios.post('http://localhost:5000/auth/check-userid', {
        userid: formData.userid,
      });

      Alert.alert(response.data.message);
    } catch (error) {
      console.error(error);
      Alert.alert('서버 오류', '아이디 중복 확인 중 오류가 발생했습니다.');
    }
  };

  const handleSignup = async () => {
    const { nickname, email, userid, password } = formData;

    if (!nickname || !email || !userid || !password) {
      Alert.alert('모든 항목을 입력해주세요.');
      return;
    }

    try {
      const response = await axios.post('http://localhost:5000/auth/signup', {
        nickname,
        email,
        userid,
        password,
      });

      if (response.data.success) {
        Alert.alert('🎉 회원가입 성공!', response.data.message);
        navigation.navigate('Home');
      } else {
        Alert.alert('❌ 실패', response.data.message);
      }
    } catch (error) {
      console.error(error);
      Alert.alert('서버 오류', '회원가입 중 문제가 발생했습니다.');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate('Home')}>
        <Text style={styles.backButtonText}>←</Text>
      </TouchableOpacity>

      <Text style={styles.title}>회원가입</Text>

      {formFields.map((field) => (
        <View key={field.id} style={styles.fieldGroup}>
          <Text style={styles.label}>{field.label}</Text>
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.input}
              placeholder={field.label.replace('*', '')}
              secureTextEntry={field.id === 'password'}
              placeholderTextColor="#999"
              value={formData[field.id as FormFieldKey]}
              onChangeText={(text) => handleInputChange(field.id as FormFieldKey, text)}
            />
            {field.hasButton && (
              <TouchableOpacity
                style={styles.fieldButton}
                onPress={() => {
                  if (field.id === 'email') {
                    sendVerificationCode();
                  } else if (field.id === 'verification') {
                    verifyCode();
                  } else if (field.id === 'userid') {
                    checkUserId();
                  } else {
                    Alert.alert(`${field.buttonText} 기능은 아직 구현되지 않았습니다.`);
                  }
                }}
              >
                <Text style={styles.fieldButtonText}>{field.buttonText}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ))}

      <TouchableOpacity style={styles.submitButton} onPress={handleSignup}>
        <Text style={styles.submitButtonText}>회원가입 완료</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#ffffff',
    padding: 30,
    paddingTop: 80,
    flexGrow: 1,
  },
  backButton: {
    position: 'absolute',
    top: 40,
    left: 20,
  },
  backButtonText: {
    fontSize: 28,
    color: '#000',
  },
  title: {
    fontSize: 40,
    fontWeight: 'bold',
    marginBottom: 40,
    color: '#000',
  },
  fieldGroup: {
    marginBottom: 30,
  },
  label: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#000',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    height: 50,
    borderWidth: 2,
    borderColor: '#000',
    borderRadius: 10,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
  },
  fieldButton: {
    marginLeft: 10,
    paddingHorizontal: 12,
    height: 35,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#838383',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#585858',
  },
  fieldButtonText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '300',
  },
  submitButton: {
    marginTop: 40,
    backgroundColor: '#2ede6e',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    alignSelf: 'center',
    width: '80%',
  },
  submitButtonText: {
    fontSize: 22,
    fontWeight: '300',
    color: '#000',
  },
});
