// screens/search_pw.tsx
import axios from 'axios';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';

// NOTE: signup.tsx와 동일한 서버 주소로 맞추세요.
const BASE_URL = 'http://localhost:5000'; // ← 당신의 서버 IP:PORT

export default function SearchPwScreen({ navigation }: any) {
    const [userId, setUserId] = useState('');
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [password, setPassword] = useState('');

    const [sending, setSending] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const [verified, setVerified] = useState(false);
    const [countdown, setCountdown] = useState(0);
const timerRef = useRef<number | null>(null);

    const isUnivEmail = (v: string) => /@(?:konkuk\.ac\.kr|kku\.ac\.kr)$/i.test(v.trim());

    useEffect(() => {
        if (countdown <= 0 && timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [countdown]);

    const startTimer = (sec: number) => {
        setCountdown(sec);
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = setInterval(() => setCountdown((s) => (s > 0 ? s - 1 : 0)), 1000);
    };

    const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

    const post = async <T,>(url: string, body: any): Promise<T> => {
        try {
            const res = await axios.post(url, body);
            return res.data as T;
        } catch (err: any) {
            const msg = err?.response?.data?.message || err?.response?.data?.error || err?.message || '요청 실패';
            throw new Error(msg);
        }
    };

    // 인증번호 전송 (/email/send)
    const handleSendCode = async () => {
        if (!email) return Alert.alert('이메일을 입력해주세요.');
        if (!isUnivEmail(email)) return Alert.alert('학교 이메일(@konkuk.ac.kr / @kku.ac.kr)만 가능합니다.');
        if (countdown > 0) return Alert.alert('안내', `잠시 후 재전송 가능 (${fmt(countdown)})`);

        try {
            setSending(true);
            const data: any = await post(`${BASE_URL}/email/send`, { email: email.trim().toLowerCase() });
            if (data?.success) {
                startTimer(180);
                Alert.alert('인증번호 전송', '메일함을 확인해주세요. (3분 이내 유효)');
            } else {
                Alert.alert('전송 실패', data?.message ?? '메일 전송 실패');
            }
        } catch (e: any) {
            Alert.alert('전송 실패', e.message);
        } finally {
            setSending(false);
        }
    };

    // 인증번호 확인 (/email/verify)
    const handleVerifyCode = async () => {
        if (!email || !code) return Alert.alert('이메일과 인증번호를 입력해주세요.');
        if (!isUnivEmail(email)) return Alert.alert('학교 이메일만 가능합니다.');

        try {
            setVerifying(true);
            const v: any = await post(`${BASE_URL}/email/verify`, {
                email: email.trim().toLowerCase(),
                code: code.trim(),
            });
            if (v?.success) {
                setVerified(true);
                Alert.alert('✅ 인증 성공', '이제 새 비밀번호를 입력하세요.');
            } else {
                setVerified(false);
                Alert.alert('❌ 인증 실패', v?.message ?? '인증번호가 일치하지 않습니다.');
            }
        } catch (e: any) {
            setVerified(false);
            Alert.alert('인증 실패', e.message);
        } finally {
            setVerifying(false);
        }
    };

    // 비밀번호 재설정 (/auth/reset-password)
    const handleResetPassword = async () => {
        if (!verified) return Alert.alert('먼저 이메일 인증을 완료해주세요.');
        if (!userId) return Alert.alert('아이디를 입력해주세요.');
        if (!email) return Alert.alert('이메일을 입력해주세요.');
        if (!password || password.length < 6) return Alert.alert('비밀번호는 6자 이상으로 설정해주세요.');

        try {
            setSubmitting(true);
            const r: any = await post(`${BASE_URL}/auth/reset-password`, {
                userid: userId.trim(),
                email: email.trim().toLowerCase(),
                password,
            });
            if (r?.success) {
                Alert.alert('완료', '비밀번호가 재설정되었습니다.', [
                    { text: '로그인 하러가기', onPress: () => navigation.navigate('Signin') },
                ]);
            } else {
                Alert.alert('실패', r?.message ?? '비밀번호 재설정에 실패했습니다.');
            }
        } catch (e: any) {
            Alert.alert('실패', e.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <ScrollView contentContainerStyle={styles.container}>
            {/* 뒤로가기 */}
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                <Text style={styles.backText}>←</Text>
            </TouchableOpacity>

            <Text style={styles.title}>비밀번호 재설정</Text>

            {/* 아이디 */}
            <View className="inputGroup" style={styles.inputGroup}>
                <Text style={styles.label}>아이디*</Text>
                <TextInput
                    style={styles.input}
                    value={userId}
                    onChangeText={setUserId}
                    placeholder="아이디 입력"
                    placeholderTextColor="#999"
                    autoCapitalize="none"
                />
            </View>

            {/* 이메일 + 전송 */}
            <View style={styles.inputGroup}>
                <Text style={styles.label}>건국대 이메일</Text>
                <View style={styles.row}>
                    <TextInput
                        style={styles.input}
                        value={email}
                        onChangeText={(t) => {
                            setEmail(t);
                            setVerified(false); // WHY: 이메일 바뀌면 인증 무효
                        }}
                        placeholder="example@kku.ac.kr"
                        placeholderTextColor="#999"
                        autoCapitalize="none"
                        keyboardType="email-address"
                    />
                    <TouchableOpacity
                        style={[styles.button, sending || countdown > 0 ? styles.disabled : null]}
                        onPress={handleSendCode}
                        disabled={sending || countdown > 0}
                    >
                        {sending ? (
                            <ActivityIndicator />
                        ) : (
                            <Text style={styles.buttonText}>{countdown > 0 ? `재전송 ${fmt(countdown)}` : '인증번호 전송'}</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </View>

            {/* 인증번호 + 확인 */}
            <View style={styles.inputGroup}>
                <Text style={styles.label}>인증번호*</Text>
                <View style={styles.row}>
                    <TextInput
                        style={styles.input}
                        value={code}
                        onChangeText={(t) => {
                            setCode(t);
                            setVerified(false);
                        }}
                        placeholder="인증번호 입력"
                        placeholderTextColor="#999"
                        autoCapitalize="none"
                        keyboardType="number-pad"
                    />
                    <TouchableOpacity
                        style={[styles.button, verifying ? styles.disabled : null]}
                        onPress={handleVerifyCode}
                        disabled={verifying}
                    >
                        {verifying ? <ActivityIndicator /> : <Text style={styles.buttonText}>인증번호 확인</Text>}
                    </TouchableOpacity>
                </View>
                {verified && <Text style={{ marginTop: 8, color: '#1a7f37' }}>이메일 인증이 완료되었습니다.</Text>}
            </View>

            {/* 새 비밀번호 */}
            <View style={styles.inputGroup}>
                <Text style={styles.label}>비밀번호*</Text>
                <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="비밀번호 입력 (6자+)"
                    placeholderTextColor="#999"
                    autoCapitalize="none"
                    secureTextEntry
                />
            </View>

            {/* 제출 */}
            <TouchableOpacity
                style={[styles.submitButton, !verified ? styles.disabled : null]}
                onPress={handleResetPassword}
                disabled={!verified || submitting}
            >
                {submitting ? <ActivityIndicator /> : <Text style={styles.submitText}>비밀번호 재설정</Text>}
            </TouchableOpacity>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { backgroundColor: '#fff', padding: 30, paddingTop: 80, flexGrow: 1 },
    backButton: { position: 'absolute', top: 40, left: 20 },
    backText: { fontSize: 28, color: '#000' },
    title: { fontSize: 32, fontWeight: 'bold', marginBottom: 40, color: '#000' },
    inputGroup: { marginBottom: 30 },
    label: { fontSize: 18, fontWeight: 'bold', marginBottom: 10, color: '#000' },
    row: { flexDirection: 'row', alignItems: 'center' },
    input: {
        flex: 1,
        height: 50,
        borderWidth: 1,
        borderColor: '#ccc',
        borderRadius: 8,
        paddingHorizontal: 12,
        backgroundColor: '#fff',
    },
    button: {
        marginLeft: 10,
        paddingHorizontal: 14,
        height: 40,
        backgroundColor: '#838383',
        justifyContent: 'center',
        borderRadius: 8,
    },
    buttonText: { color: '#fff', fontSize: 13 },
    submitButton: {
        marginTop: 50,
        backgroundColor: '#2ede6e',
        paddingVertical: 15,
        borderRadius: 10,
        alignItems: 'center',
    },
    submitText: { fontSize: 18, color: '#000' },
    disabled: { opacity: 0.6 },
});
