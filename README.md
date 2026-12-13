# Pump.fun Paper Sprint bot

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/cryoras/makefun-pump-paper-sprint-dec14/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/cryoras/makefun-pump-paper-sprint-dec14/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

[![LIVE](https://img.shields.io/badge/LIVE-u--azazex--pump--fun--paper--sprint--free--entry--six--5e97103c-brightgreen)](https://make.fun/bounties/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) [![Owner](https://img.shields.io/badge/owner-cryoras-blue)](https://github.com/cryoras/makefun-pump-paper-sprint-dec14) [![Repository](https://img.shields.io/badge/repo-makefun--pump--paper--sprint--dec14-lightgrey)](https://github.com/cryoras/makefun-pump-paper-sprint-dec14)

A deterministic, delayed-confirmation strategy for the Pump.fun paper replay. It looks for young, liquid curves with sustained net buying, several distinct buyers, and moderate upward price movement. Orders and exits are subject to replay fees, slippage, latency, liquidity, and position caps.

Competition: [Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid](https://make.fun/bounties/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c).

## Strategy and risks

The bot records one aggregate observation per mint per slot and evaluates the latest trade tape. It enters at most four candidates per batch, sizing each buy to the minimum of 0.025 SOL, the curve's reserve cap, and available cash after fees, with 1,200 bps maximum buy slippage. It requires at least six observations, at least 0.20 SOL of real reserves in code (in practice the 100 bps reserve cap combined with the 0.01 SOL minimum buy means roughly 1 SOL of real reserves is needed before an order can be placed), net recent buying of 0.22 SOL, four buys, three wallets, and 2.5% to 55% price momentum. Positions exit on an 18% loss from cost, a 22% fall from the observed peak, weak performance after 900 slots, or sustained net selling, with 10,000 bps maximum sell slippage so exits fill even in thin liquidity.

This is a heuristic for a replay, not a prediction of live trading results. Slot aggregation loses event ordering within a slot; reported reserves are post-trade; latency can make entry prices worse; concentrated buyers and fast reversals can trigger losses; and the strategy intentionally leaves much of its capital unused. A completed curve is closed by the replay.

## Local grade

The repository includes the replay shim in `vendor/makefun-bot.ts`. Run the kit's `grade-local` against this folder to measure the development window and optionally use its stress mode. Results are local diagnostics. A development grade of the earlier commit `69deee2` exists and is valid; the current code includes a later exit-retry fix that has not been re-graded yet.

## License

MIT. See [LICENSE](LICENSE).

Built for make.fun.
