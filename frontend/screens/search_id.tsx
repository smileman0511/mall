// screens/search_id.tsx
// WHY: signup.tsx의 이메일 인증 플로우(/email/send, /email/verify)를 그대로 사용.
//      인증 성공하면 이메일에 매칭되는 아이디를 추가 조회해 화면에 표시.

import { NativeStackScreenProps } from '@react-navigation/native-stack';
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

type RootStackParamList = {
    Home: undefined;
    Signin: undefined;
    Search_id: undefined;
};

type Props = NativeStackScreenProps<RootStackParamList, 'Search_id'>;

// NOTE: signup.tsx와 동일한 서버 주소/포트를 사용하세요.
const BASE_URL = 'http://localhost:5000'; // <-- 당신의 서버 IP:PORT 로 맞추기

// WHY: 재사용 가능한 요청 헬퍼(서버 메시지를 그대로 노출)
async function post<T = any>(url: string, body: Record<string, any>) {
    try {
        const res = await axios.post<T>(url, body);
        return res.data as T;
    } catch (err: any) {
        const msg =
            err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            '요청 실패';
        throw new Error(msg);
    }
}

export default function SearchIdScreen({ navigation }: Props) {
    const [email, setEmail] = useState('');
    const [verification, setVerification] = useState('');
    const [foundId, setFoundId] = useState<string | null>(null);

    const [sending, setSending] = useState(false);
    const [verifying, setVerifying] = useState(false);

    const [countdown, setCountdown] = useState(0); // sec
const timerRef = useRef<number | null>(null);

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

    const fmt = (s: number) => {
        const m = Math.floor(s / 60)
            .toString()
            .padStart(2, '0');
        const ss = (s % 60).toString().padStart(2, '0');
        return `${m}:${ss}`;
    };

    const isUnivEmail = (v: string) =>
        /@(?:kku\.ac\.kr)$/i.test(v.trim());

    // --- 이메일로 인증번호 전송 (signup.tsx와 동일 라우트) ---
    const sendVerificationCode = async () => {
        if (!email) return Alert.alert('이메일을 입력해주세요.');
        if (!isUnivEmail(email)) {
            return Alert.alert('학교 이메일(@kku.ac.kr)만 가능합니다.');
        }
        if (countdown > 0) {
            return Alert.alert('안내', `잠시 후 재전송 가능 (${fmt(countdown)})`);
        }

        try {
            setSending(true);
            const data: any = await post(`${BASE_URL}/email/send`, {
                email: email.trim().toLowerCase(),
            });
            if (data?.success) {
                Alert.alert('인증번호가 이메일로 전송되었습니다.');
                startTimer(180); // 3분
            } else {
                Alert.alert('전송 실패', data?.message ?? '메일 전송 실패');
            }
        } catch (e: any) {
            Alert.alert('전송 실패', e.message);
        } finally {
            setSending(false);
        }
    };

    // --- 인증번호 확인 → 아이디 조회 ---
    const verifyCodeAndFetchId = async () => {
        if (!email || !verification) {
            return Alert.alert('이메일과 인증번호를 모두 입력해주세요.');
        }
        if (!isUnivEmail(email)) {
            return Alert.alert('학교 이메일만 가능합니다.');
        }

        try {
            setVerifying(true);

            // 1) 인증 확인 (signup.tsx와 동일 라우트)
            const verifyRes: any = await post(`${BASE_URL}/email/verify`, {
                email: email.trim().toLowerCase(),
                code: verification.trim(),
            });
            if (!verifyRes?.success) {
                return Alert.alert('❌ 인증 실패', verifyRes?.message ?? '인증번호가 일치하지 않습니다.');
            }

            // 2) 이메일 → 아이디 조회 (우선 /auth/find-userid, 없으면 /user/find-id로 폴백)
            let userId: string | null = null;
            try {
                const r1: any = await post(`${BASE_URL}/auth/find-userid`, {
                    email: email.trim().toLowerCase(),
                });
                userId = r1?.userId ?? r1?.userid ?? null;
            } catch {
                try {
                    const r2: any = await post(`${BASE_URL}/user/find-id`, {
                        email: email.trim().toLowerCase(),
                    });
                    userId = r2?.userId ?? r2?.userid ?? null;
                } catch {
                    // WHY: 서버에 조회 라우트가 없는 경우 사용자에게 안내
                    Alert.alert(
                        '인증 성공',
                        '아이디 조회 API가 필요합니다. 서버에 POST /auth/find-userid(또는 /user/find-id) 라우트를 추가해주세요.\n응답: { userId }'
                    );
                }
            }

            setFoundId(userId);
            Alert.alert('✅ 인증 성공', userId ? `해당 이메일의 아이디는 "${userId}" 입니다.` : '해당 이메일의 아이디를 찾을 수 없습니다.');
        } catch (e: any) {
            // WHY: 400 원인(도메인 제한/미요청/코드오류)을 그대로 표시
            console.error('[verifyCode]', e.message);
            Alert.alert('인증 실패', e.message);
        } finally {
            setVerifying(false);
        }
    };

    const formFields = [
        { id: 'email', label: '건국대 이메일*', buttonText: countdown > 0 ? `재전송 ${fmt(countdown)}` : '인증번호 전송' },
        { id: 'verification', label: '인증번호*', buttonText: '인증번호 확인' },
    ] as const;

    return (
        <ScrollView contentContainerStyle={styles.container}>
            <TouchableOpacity style={styles.backButton} onPress={() => navigation.navigate('Home')}>
                <Text style={styles.backButtonText}>←</Text>
            </TouchableOpacity>

            <Text style={styles.title}>아이디 찾기</Text>

            {formFields.map((f) => (
                <View key={f.id} style={styles.fieldGroup}>
                    <Text style={styles.label}>{f.label}</Text>
                    <View style={styles.row}>
                        <TextInput
                            style={styles.input}
                            placeholder={f.id === 'email' ? 'example@kku.ac.kr' : '123456'}
                            value={f.id === 'email' ? email : verification}
                            onChangeText={(t) => {
                                if (f.id === 'email') {
                                    setEmail(t);
                                    setFoundId(null);
                                } else {
                                    setVerification(t);
                                }
                            }}
                            keyboardType={f.id === 'email' ? 'email-address' : 'number-pad'}
                            autoCapitalize="none"
                            placeholderTextColor="#999"
                        />
                        <TouchableOpacity
                            style={[
                                styles.fieldButton,
                                (f.id === 'email' && (sending || countdown > 0)) || (f.id === 'verification' && verifying)
                                    ? styles.disabled
                                    : null,
                            ]}
                            disabled={(f.id === 'email' && (sending || countdown > 0)) || (f.id === 'verification' && verifying)}
                            onPress={() => {
                                if (f.id === 'email') sendVerificationCode();
                                else verifyCodeAndFetchId();
                            }}
                        >
                            {(f.id === 'email' && sending) || (f.id === 'verification' && verifying) ? (
                                <ActivityIndicator />
                            ) : (
                                <Text style={styles.fieldButtonText}>{f.buttonText}</Text>
                            )}
                        </TouchableOpacity>
                    </View>

                    {f.id === 'verification' && foundId !== null && (
                        <View style={styles.resultBox}>
                            <Text style={styles.resultTitle}>아이디</Text>
                            <Text style={styles.resultValue}>{foundId || '조회된 아이디가 없습니다.'}</Text>
                        </View>
                    )}
                </View>
            ))}

            <TouchableOpacity style={styles.submitButton} onPress={() => navigation.navigate('Signin')}>
                <Text style={styles.submitButtonText}>로그인 화면</Text>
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
    row: { flexDirection: 'row', alignItems: 'center' },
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
    fieldButtonText: { color: '#fff', fontSize: 13, fontWeight: '300' },
    disabled: { opacity: 0.6 },
    submitButton: {
        marginTop: 40,
        backgroundColor: '#2ede6e',
        borderRadius: 10,
        paddingVertical: 14,
        alignItems: 'center',
        alignSelf: 'center',
        width: '80%',
    },
    submitButtonText: { fontSize: 22, fontWeight: '300', color: '#000' },
    resultBox: {
        marginTop: 16,
        padding: 14,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#dcdcdc',
        backgroundColor: '#f7f7f7',
    },
    resultTitle: { fontSize: 14, color: '#666', marginBottom: 6 },
    resultValue: { fontSize: 18, fontWeight: '600', color: '#111' },
});
