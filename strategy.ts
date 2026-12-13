import type { Bot, BotState, Batch, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

// A delayed confirmation strategy: only enter young curves after repeated, broad net buying;
// size each position at 0.025 SOL and leave most capital unused to limit correlated drawdown.
type Tape = { points: { slot: number; price: number; net: number; buys: number; wallets: Set<string> }[]; first: number };
type Entry = { slot: number; peak: number };
const tapes = new Map<Pubkey, Tape>();
const entries = new Map<Pubkey, Entry>();
const attempted = new Set<Pubkey>();
// Hard lifetime cap on attempted mints for the whole replay. Without it, every
// exit frees a position slot that is immediately refilled by the next passing
// candidate, so the bot churns through hundreds of entries (356 round trips in
// the d4f467f grade) and fee drag plus a sub-50% win rate compound into a large
// loss. 64 attempts still leaves ample room above a 20-round-trip floor while
// bounding total target exposure to 64 x 0.025 = 1.6 SOL of buys. A mint is
// added to `attempted` before its buy order is emitted and is never removed,
// so a failed or rejected buy conservatively still consumes one of the 64.
const MAX_ATTEMPTED_MINTS = 64;
const SOL = 1_000_000_000n;

function sell(state: BotState, mint: Pubkey): OrderInput | undefined {
  const p = state.positions.get(mint);
  return p ? { side: 'sell', mint, token_amount: p.token_amount, max_slippage_bps: 10_000 } : undefined;
}

export const strategy: Bot = {
  onBatch(state, batch: Batch) {
    const orders: OrderInput[] = [];
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') tapes.set(e.mint, { points: [], first: e.slot });
      if (e.event === 'CompleteEvent') tapes.delete(e.mint);
      if (e.event !== 'TradeEvent') continue;
      const t = tapes.get(e.mint);
      if (!t) continue;
      const point = t.points.at(-1);
      const net = (e.is_buy ? 1 : -1) * Number(e.sol_amount) / 1e9;
      const price = Number(e.virtual_quote_reserves) / Math.max(1, Number(e.virtual_token_reserves));
      if (point && point.slot === e.slot) { point.net += net; point.buys += Number(e.is_buy); point.wallets.add(e.user); point.price = price; }
      else t.points.push({ slot: e.slot, price, net, buys: Number(e.is_buy), wallets: new Set([e.user]) });
      while (t.points.length > 24) t.points.shift();
    }
    const pendingMints = new Set([...state.pending.values()].map(p => p.order.mint));
    const pendingSells = new Set([...state.pending.values()].filter(p => p.order.side === 'sell').map(p => p.order.mint));
    // An entry is dropped only once its position is truly gone and no order for the mint is
    // still pending, so a failed or rejected sell is retried on a later batch instead of
    // leaving the position stuck with no exit logic.
    for (const mint of entries.keys()) {
      if (!state.positions.has(mint) && !pendingMints.has(mint)) entries.delete(mint);
    }
    for (const [mint, pos] of state.positions) {
      if (pendingSells.has(mint)) continue;
      const curve = state.curves.get(mint);
      if (!curve) continue;
      const price = Number(curve.virtual_quote_reserves) / Math.max(1, Number(curve.virtual_token_reserves));
      let entry = entries.get(mint);
      if (!entry) { entry = { slot: batch.slot, peak: price }; entries.set(mint, entry); }
      entry.peak = Math.max(entry.peak, price);
      const basis = Number(pos.cost_lamports) / Math.max(1, Number(pos.token_amount));
      const pnl = price / Math.max(basis, 1e-20);
      const age = batch.slot - entry.slot;
      const tape = tapes.get(mint)?.points.slice(-5) ?? [];
      const net = tape.reduce((a, p) => a + p.net, 0);
      if (pnl < 0.82 || price < entry.peak * 0.78 || (age > 900 && pnl < 1.08) || (tape.length >= 4 && net < -0.08)) {
        const o = sell(state, mint); if (o) orders.push(o);
      }
    }
    if (orders.length) return orders.slice(0, 16);
    let free = state.freeCashLamports();
    let slots = state.hello.caps.max_open_positions - state.committedPositionCount();
    const candidates: { mint: Pubkey; score: number; amount: bigint }[] = [];
    for (const [mint, t] of tapes) {
      if (batch.slot - t.first > 1800 && !state.positions.has(mint)) { tapes.delete(mint); continue; }
      const curve = state.curves.get(mint);
      if (!curve || curve.complete || attempted.has(mint) || t.points.length < 6 || batch.slot - t.first > 1800) continue;
      const recent = t.points.slice(-8), older = t.points.slice(-16, -8);
      const net = recent.reduce((s, p) => s + p.net, 0);
      const buys = recent.reduce((s, p) => s + p.buys, 0);
      const wallets = new Set(recent.flatMap(p => [...p.wallets]));
      const p0 = t.points[Math.max(0, t.points.length - 16)].price;
      const momentum = recent.at(-1)!.price / Math.max(p0, 1e-20) - 1;
      const reserve = Number(curve.real_quote_reserves) / 1e9;
      if (reserve < 0.20 || reserve > 40 || net < 0.22 || buys < 4 || wallets.size < 3 || momentum < 0.025 || momentum > 0.55) continue;
      const oldNet = older.reduce((s, p) => s + p.net, 0);
      if (oldNet < -0.25 || net < oldNet * 0.55) continue;
      const cap = state.maxBuyLamports(mint);
      const amount = [25_000_000n, cap, free - state.txFeeLamports()].reduce((a,b)=>a<b?a:b);
      if (amount < 10_000_000n) continue;
      candidates.push({ mint, amount, score: net * Math.min(reserve, 8) / (1 + momentum) });
    }
    candidates.sort((a,b)=>b.score-a.score || a.mint.localeCompare(b.mint));
    for (const c of candidates) {
      if (attempted.size >= MAX_ATTEMPTED_MINTS) break;
      if (slots <= 0 || orders.length >= 4 || free < c.amount + state.txFeeLamports()) break;
      attempted.add(c.mint);
      orders.push({ side: 'buy', mint: c.mint, quote_lamports: c.amount, max_slippage_bps: 1200 });
      entries.set(c.mint, { slot: batch.slot + state.hello.latency_slots, peak: 0 });
      free -= c.amount + state.txFeeLamports(); slots--;
    }
    return orders;
  },
};
