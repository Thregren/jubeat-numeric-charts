# Jubeat 数字谱

谱面查看器的数字谱转换算法，以及统一歌曲库截至 **2026-12-05** 的数字谱快照。每个曲目条目对应一个 UTF-8 TXT，难度按 **EXT → ADV → BSC** 排列。同名曲和谱面变体按母库条目保留。

- [使用教程](使用教程.md) · [算法说明](算法.md) · [数字谱示例](tools/examples/example.txt)
- [按版本浏览 TXT](charts) · [曲目索引](charts/index.json) · [ZIP 的 SHA-256](charts/packages/SHA256SUMS)

## 按版本下载

共 **3,124 个曲目 TXT、9,312 张谱面、17 个版本 ZIP**。有 32 个曲目条目共缺 60 张难度谱面，其中包含两个无音符占位难度。对应段落保留在 TXT 中。

| 版本 | 曲目 TXT | 谱面数 | 缺位 | 下载 |
| --- | ---: | ---: | ---: | --- |
| jubeat | 60 | 180 | 0 | [ZIP](charts/packages/jubeat.zip) |
| jubeat ripples | 53 | 159 | 0 | [ZIP](charts/packages/jubeat-ripples.zip) |
| jubeat ripples APPEND | 21 | 63 | 0 | [ZIP](charts/packages/jubeat-ripples-append.zip) |
| jubeat knit | 76 | 228 | 0 | [ZIP](charts/packages/jubeat-knit.zip) |
| jubeat plus | 1340 | 4018 | 2 | [ZIP](charts/packages/jubeat-plus.zip) |
| jukebeat | 72 | 216 | 0 | [ZIP](charts/packages/jukebeat.zip) |
| jubeat copious | 51 | 153 | 0 | [ZIP](charts/packages/jubeat-copious.zip) |
| jubeat copious APPEND | 34 | 102 | 0 | [ZIP](charts/packages/jubeat-copious-append.zip) |
| jubeat saucer | 260 | 780 | 0 | [ZIP](charts/packages/jubeat-saucer.zip) |
| jubeat saucer fulfill | 106 | 318 | 0 | [ZIP](charts/packages/jubeat-saucer-fulfill.zip) |
| jubeat prop | 132 | 396 | 0 | [ZIP](charts/packages/jubeat-prop.zip) |
| jubeat Qubell | 157 | 471 | 0 | [ZIP](charts/packages/jubeat-qubell.zip) |
| jubeat clan | 176 | 528 | 0 | [ZIP](charts/packages/jubeat-clan.zip) |
| jubeat festo | 260 | 780 | 0 | [ZIP](charts/packages/jubeat-festo.zip) |
| jubeat Ave. | 77 | 231 | 0 | [ZIP](charts/packages/jubeat-ave.zip) |
| jubeat beyond the Ave. | 148 | 440 | 4 | [ZIP](charts/packages/jubeat-beyond-ave.zip) |
| 音乐魔方 | 101 | 249 | 54 | [ZIP](charts/packages/%E9%9F%B3%E4%B9%90%E9%AD%94%E6%96%B9.zip) |

## 本地运行

导出使用 Node.js 18 及以上版本。打包和核验使用 Python 3.10 及以上版本。两者均使用标准库。

```sh
node tools/export.cjs --chart tools/examples/example.mc --out practice.txt
node tools/export.cjs --library "/path/to/统一歌曲库" --out my-catalog
python3 tools/pack.py my-catalog
python3 tools/pack.py my-catalog --verify
```

可用 `node --test` 运行数字谱回归用例。核心来自 [jubeat-chart-viewer v0.7.36](https://github.com/Thregren/jubeat-chart-viewer/tree/d56cd35ee56e575aa1493db27b5f5423e6185084)。

## 授权

[MIT 许可](LICENSE)适用于代码和合成示例。曲库生成的 TXT 及其 ZIP 保留原谱面权利归属，曲目和谱面权利归相应权利人。
