// server/routes/auction.js
// index.js 에서:
//   const auctionRouter = require('./routes/auction');
//   app.use('/auction', auctionRouter);

const express = require('express');
const router = express.Router();

let pool;
try {
  const db = require('../db');      // 프로젝트의 DB 모듈 (mysql 또는 mysql2 래퍼)
  pool = db.pool || db;
  console.log('✅ auction router: DB module loaded');
} catch (e) {
  console.error('[auction] DB pool load failed. Check ../db path.');
  throw e;
}

// ---------- 공통 유틸 ----------
const toInt = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

function execQuery(executor, sql, params = []) {
  return new Promise((resolve, reject) => {
    try {
      // 콜백 스타일 (mysql)
      if (typeof executor.query === 'function' && executor.query.length >= 3) {
        executor.query(sql, params, (err, rows, fields) => {
          if (err) return reject(err);
          resolve([rows, fields]);
        });
        return;
      }
      // 프로미스 스타일 (mysql2/promise)
      const ret = executor.query(sql, params);
      if (ret && typeof ret.then === 'function') ret.then(resolve).catch(reject);
      else resolve(ret);
    } catch (e) { reject(e); }
  });
}
function toRows(result) {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0];
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.rows)) return result.rows;
  if (result && typeof result === 'object' && !('insertId' in result)) return [result];
  return [];
}
function firstRow(result) { const rows = toRows(result); return rows.length ? rows[0] : null; }

async function getConnCompat() {
  if (pool && typeof pool.getConnection === 'function') {
    const conn = await pool.getConnection();
    return {
      query: (sql, params) => execQuery(conn, sql, params),
      begin: () => new Promise((res, rej) => conn.beginTransaction((e)=>e?rej(e):res())),
      commit: () => new Promise((res, rej) => conn.commit((e)=>e?rej(e):res())),
      rollback: () => new Promise((res) => conn.rollback(()=>res())),
      release: () => conn.release(),
    };
  }
  if (pool && typeof pool.query === 'function') {
    return {
      query: (sql, params) => execQuery(pool, sql, params),
      begin: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
    };
  }
  throw new Error('[auction] DB module does not expose query()');
}

// ---------- 테이블 스키마 탐지 (한 번만) ----------
let bidShapeCache = null;
async function loadBidShape(executor) {
  if (bidShapeCache) return bidShapeCache;
  const res = await execQuery(
    executor,
    `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'Bid'`
  );
  const cols = toRows(res).map(r => String(r.COLUMN_NAME).toLowerCase());
  bidShapeCache = {
    hasBidder: cols.includes('bidder'),
    hasUserId: cols.includes('user_id'),
  };
  return bidShapeCache;
}

// bidder 닉네임 -> userid (없으면 admin/tempuser 대체)
async function resolveUserId(executor, nameOrId) {
  const r1 = firstRow(await execQuery(
    executor,
    `SELECT userid FROM users WHERE nickname = ? OR userid = ? LIMIT 1`,
    [nameOrId, nameOrId]
  ));
  if (r1 && r1.userid) return r1.userid;

  const r2 = firstRow(await execQuery(
    executor,
    `SELECT userid FROM users WHERE userid IN ('admin','tempuser') ORDER BY userid LIMIT 1`
  ));
  return (r2 && r2.userid) ? r2.userid : 'admin';
}

// ---------- 경매 생성 유연 INSERT ----------
const AUCTION_DURATION_HOURS = 24;

async function insertAuctionFlexible(conn, { productId, startPrice, minBid, userIdMaybe }) {
  const variants = [
    {
      sql: `INSERT INTO Auction (product_id, user_id, start_price, min_bid, is_active, start_time, end_time)
            VALUES (?,?,?,?,?, NOW(), DATE_ADD(NOW(), INTERVAL ? HOUR))`,
      params: [String(productId), userIdMaybe, startPrice, minBid, 1, AUCTION_DURATION_HOURS],
    },
    {
      sql: `INSERT INTO Auction (product_id, user_id, start_price, min_bid, is_active, end_time)
            VALUES (?,?,?,?,?, DATE_ADD(NOW(), INTERVAL ? HOUR))`,
      params: [String(productId), userIdMaybe, startPrice, minBid, 1, AUCTION_DURATION_HOURS],
    },
    {
      sql: `INSERT INTO Auction (product_id, start_price, min_bid, is_active, end_time)
            VALUES (?,?,?,?, DATE_ADD(NOW(), INTERVAL ? HOUR))`,
      params: [String(productId), startPrice, minBid, 1, AUCTION_DURATION_HOURS],
    },
    { // end_time 없는 환경
      sql: `INSERT INTO Auction (product_id, start_price, min_bid, is_active)
            VALUES (?,?,?,1)`,
      params: [String(productId), startPrice, minBid],
    },
  ];

  let lastErr;
  for (const v of variants) {
    try {
      const ret = await conn.query(v.sql, v.params);
      const ok = Array.isArray(ret) ? ret[0] : ret;
      if (ok && ok.insertId != null) return ok.insertId;
      if (ok && typeof ok === 'object' && 'affectedRows' in ok) return ok.insertId || 0;
      return 0;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('auction insert failed');
}

// ---------- 라우트 ----------

// 최신 경매의 입찰 목록
router.get('/bids', async (req, res) => {
  const productId = toInt(req.query.productId);
  if (!productId) return res.status(400).json({ success: false, message: 'productId required' });

  try {
    const aRes = await execQuery(
      pool,
      `SELECT auction_id, min_bid, start_price, is_active
         FROM Auction
        WHERE product_id = ?
        ORDER BY auction_id DESC
        LIMIT 1`,
      [String(productId)]
    );
    const aRow = firstRow(aRes);
    if (!aRow) return res.json({ success: true, bids: [] });

    const shape = await loadBidShape(pool);

    let sql;
    if (shape.hasBidder) {
      sql = `SELECT bid_id AS id, bidder, bid_price AS price, bid_time AS created_at
               FROM Bid
              WHERE auction_id = ?
              ORDER BY bid_time DESC`;
    } else if (shape.hasUserId) {
      sql = `SELECT b.bid_id AS id,
                    COALESCE(u.nickname, u.userid, '') AS bidder,
                    b.bid_price AS price,
                    b.bid_time  AS created_at
               FROM Bid b
          LEFT JOIN users u ON u.userid = b.user_id
              WHERE b.auction_id = ?
              ORDER BY b.bid_time DESC`;
    } else {
      sql = `SELECT bid_id AS id, '' AS bidder, bid_price AS price, bid_time AS created_at
               FROM Bid
              WHERE auction_id = ?
              ORDER BY bid_time DESC`;
    }

    const bRes = await execQuery(pool, sql, [aRow.auction_id]);
    return res.json({ success: true, bids: toRows(bRes) });
  } catch (e) {
    console.error('[GET /auction/bids] error', e);
    return res.status(500).json({ success: false, message: 'failed to load bids' });
  }
});

// 입찰 등록(경매 자동 생성)
router.post('/bid', async (req, res) => {
  const productId = toInt(req.body.productId);
  const bidder    = (req.body.bidder || '').trim(); // 닉네임 or userid
  const price     = toInt(req.body.price);
  const bodyStart = toInt(req.body.startPrice);

  if (!productId || !bidder || !price) {
    return res.status(400).json({ success: false, message: 'invalid params' });
  }

  const conn = await getConnCompat();
  try {
    await conn.begin();

    // 1) 최신 경매
    const aRes = await conn.query(
      `SELECT auction_id, min_bid
         FROM Auction
        WHERE product_id = ?
        ORDER BY auction_id DESC
        LIMIT 1`,
      [String(productId)]
    );
    const aRow = firstRow(aRes);
    let auctionId, minBid;

    if (!aRow) {
      // 2) 경매 생성
      const pRes = await conn.query(
        `SELECT p.price, p.seller_id AS seller_nick, u.userid AS seller_userid
           FROM product p
      LEFT JOIN users   u ON u.nickname = p.seller_id
          WHERE p.product_id = ?
          LIMIT 1`,
        [productId]
      );
      const pRow = firstRow(pRes);

      let startPrice = 0;
      if (pRow && pRow.price != null) startPrice = toInt(pRow.price);
      if (!startPrice && bodyStart)   startPrice = bodyStart;
      if (!startPrice) {
        await conn.rollback();
        return res.status(404).json({ success: false, message: 'product not found (no price)' });
      }
      minBid = Math.floor(startPrice * 0.7);

      // user_id 보장
      let userIdMaybe = (pRow && pRow.seller_userid) ? pRow.seller_userid : null;
      if (!userIdMaybe) userIdMaybe = await resolveUserId(conn, 'admin');

      auctionId = await insertAuctionFlexible(conn, {
        productId, startPrice, minBid, userIdMaybe,
      });
    } else {
      auctionId = aRow.auction_id;
      minBid    = toInt(aRow.min_bid);
    }

    // 3) 현재 최고가
    const maxRes = await conn.query(
      `SELECT COALESCE(MAX(bid_price),0) AS maxPrice FROM Bid WHERE auction_id = ?`,
      [auctionId]
    );
    const maxRow   = firstRow(maxRes);
    const maxPrice = toInt(maxRow && maxRow.maxPrice != null ? maxRow.maxPrice : 0);

    // 4) 검증
    if (price < minBid) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: `최소 입찰가(${minBid.toLocaleString()}) 이상이어야 합니다.` });
    }
    if (price <= maxPrice) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: `현재 최고가(${maxPrice.toLocaleString()})보다 큰 금액이어야 합니다.` });
    }

    // 5) Bid INSERT (스키마에 맞게 동적 구성)
    const shape = await loadBidShape(conn);
    const cols = ['auction_id', 'bid_price'];
    const vals = [auctionId, price];

    if (shape.hasBidder) {
      cols.push('bidder');
      vals.push(bidder);
    }
    if (shape.hasUserId) {
      cols.push('user_id');
      vals.push(await resolveUserId(conn, bidder));
    }

    const ph = cols.map(() => '?').join(',');
    const sql = `INSERT INTO Bid (${cols.join(',')}) VALUES (${ph})`;
    const ins = await conn.query(sql, vals);
    const ok  = Array.isArray(ins) ? ins[0] : ins;

    await conn.commit();

    return res.json({
      success: true,
      bid: {
        id: ok.insertId,
        bidder,
        price,
        created_at: new Date().toISOString(),
      },
    });
  } catch (e) {
    try { await conn.rollback(); } catch {}
    console.error('[POST /auction/bid] error', e);
    return res.status(500).json({ success: false, message: 'bid failed' });
  } finally {
    try { conn.release(); } catch {}
  }
});

/* =========================
   ✅ 경매 일정 API (추가)
   - POST /auction/schedule  : 일정 저장/갱신
   - GET  /auction/schedule  : 일정 조회
   ========================= */

// 일정 저장/갱신
router.post('/schedule', async (req, res) => {
  try {
    const productId = toInt(req.body.productId);
    const startAt   = req.body.startAt;
    const endAt     = req.body.endAt;

    if (!productId) {
      return res.status(400).json({ success: false, message: 'productId required' });
    }
    if (!startAt || !endAt) {
      return res.status(400).json({ success: false, message: 'startAt and endAt required' });
    }

    const s = new Date(startAt);
    const e = new Date(endAt);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) {
      return res.status(400).json({ success: false, message: 'invalid datetime format' });
    }

    await execQuery(
      pool,
      `REPLACE INTO auction_schedule(product_id, start_at, end_at) VALUES (?, ?, ?)`,
      [String(productId), s, e]
    );

    return res.json({ success: true });
  } catch (e) {
    console.error('[POST /auction/schedule] error', e);
    return res.status(500).json({ success: false, message: 'failed to save schedule' });
  }
});

// 일정 조회
router.get('/schedule', async (req, res) => {
  try {
    const productId = toInt(req.query.productId);
    if (!productId) {
      return res.status(400).json({ success: false, message: 'productId required' });
    }

    const r = await execQuery(
      pool,
      `SELECT product_id, start_at, end_at
         FROM auction_schedule
        WHERE product_id = ?
        LIMIT 1`,
      [String(productId)]
    );
    const row = firstRow(r);
    if (!row) return res.json({ success: true, schedule: null });

    return res.json({ success: true, schedule: row });
  } catch (e) {
    console.error('[GET /auction/schedule] error', e);
    return res.status(500).json({ success: false, message: 'failed to load schedule' });
  }
});

module.exports = router;
