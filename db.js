const mysql = require('mysql2');
const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: '1234', // 👈 워크벤치에서 설정한 비밀번호
  database: 'mall_db', // 👈 생성한 데이터베이스 이름
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});
module.exports = pool;