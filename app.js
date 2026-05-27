const express = require('express');
const path = require('path');
const cors = require('cors'); // 💡 추가
const app = express();

app.use(cors()); // 💡 프론트엔드 접근 허용

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// 라우터 연결
app.use('/auction', require('./routes/auction'));
app.use('/auth', require('./routes/auth'));
app.use('/email', require('./routes/email'));
app.use('/notices', require('./routes/notices'));
app.use('/product', require('./routes/product'));
app.use('/report', require('./routes/report'));
app.use('/reviews', require('./routes/reviews'));
app.use('/reviewSummary', require('./routes/reviewSummary'));
app.use('/upload', require('./routes/upload'));
app.use('/user', require('./routes/user'));

// 💡 포트를 5000번으로 변경하여 프론트엔드와의 충돌 방지
const PORT = 5000;
app.listen(PORT, () => {
  console.log(`서버가 http://localhost:${PORT} 에서 실행 중입니다.`);
});