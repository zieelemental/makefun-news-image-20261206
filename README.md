# makefun-news-image-20261206

[![Make.fun competition](https://make.fun/badge/news-image-20261206.svg)](https://make.fun/bounty/news-image-20261206?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)
[![Rank](https://make.fun/badge/news-image-20261206/zieelemental/makefun-news-image-20261206/rank.svg)](https://make.fun/bounty/news-image-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)
[![Reward](https://make.fun/badge/news-image-20261206/zieelemental/makefun-news-image-20261206/reward.svg)](https://make.fun/bounty/news-image-20261206?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)

This is my entry for the "Sum up 6 December's world news in one image" bounty ($100 prize): a code-drawn newspaper front page, "THE WORLD IN ONE DAY — SUNDAY 6 DECEMBER 2026", with six stories from around the world: the Reko Diq mine siege ending in Pakistan, the Fujian expressway tunnel fire in China, the Fort Hood shooter executed in the United States, Mike Waltz named White House press secretary, an F-16 down near Hormuz, and rain flooding Gaza tent camps — plus an "ALSO TODAY" ticker (Brentford 1–1 Man City, Hadjar on pole in Abu Dhabi, Australia's heatwave, the Euro 2028 draw, Bitcoin below $41K).

## Run it

```bash
OUTPUT_DIR=/tmp/out node main.ts
# writes /tmp/out/entry.png (1024x1024, ~26 KB)
```

## About this entry

This entry was built for the bounty `news-image-20261206` ($100 prize). The program `main.ts` is fully deterministic — run it twice and you get byte-identical output — and it draws the whole image from code (a pixel canvas, a hand-written PNG encoder and a 5×7 bitmap font; no photos or artwork from anyone else) and writes it to `/output/entry.png`.

Built for [make.fun](https://make.fun/?ref=yxvetxp5&utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206).

Stories grounded in reporting from 6 December 2026 (CNN, BBC, NPR, Al Jazeera, Xinhua via Chinese media and others, as cited in the build notes).
