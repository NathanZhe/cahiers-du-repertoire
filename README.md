# 手册名录 · Cahiers du Répertoire

非官方的影迷工具，与《电影手册》杂志无关。

查询一部电影的导演是否受到《电影手册》（Cahiers du cinéma）好评。

- 网页：https://nathanzhe.github.io/cahiers-du-repertoire/
- Chrome 插件：`extension/` 文件夹，在豆瓣电影和 Letterboxd 影片页的导演名旁边加标签。

## 安装插件（自用）
1. 下载本仓库（Code → Download ZIP）并解压。
2. Chrome 打开 `chrome://extensions`，打开右上角"开发者模式"。
3. 点"加载已解压的扩展程序"，选择 `extension` 文件夹。

插件每天从网页地址读取一次最新数据；读不到时用插件里自带的数据。

## 数据
- `data/lookup.json`：由《手册好导演总表》xlsx 生成，导演英文名/原名和豆瓣、Letterboxd 编号来自 Wikidata。
- 更新：`scripts/build.sh 手册好导演总表-YYYY-MM-DD.xlsx`
- 电影节片单：`node scripts/import_festival.js 片单.csv berlinale-2027 "2027 柏林电影节" 官方链接`（CSV 列：title, orig, director, section）
