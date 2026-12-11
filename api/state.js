import { neon } from "@neondatabase/serverless";

const STATE_ID = "diptera-collection-main";
const connectionString =
  process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
const sql = connectionString ? neon(connectionString) : null;

let tableReady = null;

function defaultState() {
  return {
    meta: {
      version: 4,
      name: "沈阳大学生命科学与工程学院双翅目标本库",
      updatedAt: new Date().toISOString(),
    },
    records: [],
    originalBottles: [],
    activity: [],
  };
}

async function ensureTable() {
  if (!sql) {
    throw new Error("DATABASE_URL or POSTGRES_URL is not configured");
  }
  if (!tableReady) {
    tableReady = sql`
      CREATE TABLE IF NOT EXISTS diptera_app_state (
        id TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  }
  await tableReady;
}

function sendJson(res, status, payload) {
  res.status(status);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function parseBody(body) {
  if (typeof body === "string") return JSON.parse(body);
  if (body && typeof body === "object") return body;
  throw new Error("请求体为空或格式错误");
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, PUT, OPTIONS");
    res.status(204).end();
    return;
  }

  if (req.method === "GET") {
    try {
      await ensureTable();
      const rows = await sql`
        SELECT state
        FROM diptera_app_state
        WHERE id = ${STATE_ID}
        LIMIT 1
      `;
      if (!rows.length) {
        sendJson(res, 200, defaultState());
        return;
      }
      sendJson(res, 200, JSON.parse(rows[0].state));
    } catch (error) {
      sendJson(res, 500, { error: `读取云端数据失败: ${error.message}` });
    }
    return;
  }

  if (req.method === "PUT") {
    const expectedToken = process.env.EDIT_TOKEN;
    if (!expectedToken) {
      sendJson(res, 503, { error: "服务端尚未配置 EDIT_TOKEN" });
      return;
    }
    if (req.headers["x-edit-token"] !== expectedToken) {
      sendJson(res, 401, { error: "编辑口令不正确" });
      return;
    }

    try {
      const state = parseBody(req.body);
      if (!Array.isArray(state.records) || !Array.isArray(state.originalBottles)) {
        throw new Error("缺少 records 或 originalBottles 数组");
      }
      await ensureTable();
      const encoded = JSON.stringify(state);
      await sql`
        INSERT INTO diptera_app_state (id, state, updated_at)
        VALUES (${STATE_ID}, ${encoded}, NOW())
        ON CONFLICT (id)
        DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()
      `;
      sendJson(res, 200, {
        ok: true,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      sendJson(res, 400, { error: `保存云端数据失败: ${error.message}` });
    }
    return;
  }

  res.setHeader("Allow", "GET, PUT, OPTIONS");
  sendJson(res, 405, { error: "不支持的请求方法" });
}
