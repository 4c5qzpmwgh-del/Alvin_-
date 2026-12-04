// 食譜產生器：依「食材搭配」的食材與烹煮方式（爐具／氣炸鍋／烤箱／微波爐／電鍋）產生步驟、溫度與時間
// 每個步驟：[說明, 分鐘]

export const METHODS = {
  stove: { name: '爐具', en: 'Stove' },
  air: { name: '氣炸鍋', en: 'Air fryer' },
  oven: { name: '烤箱', en: 'Oven' },
  micro: { name: '微波爐', en: 'Microwave' },
  steam: { name: '電鍋', en: 'Rice cooker' },
};

// 烹調方式對應到餐點名稱的動詞
export const METHOD_VERB = {
  stove: ['煎', '炒', '水煮'], air: ['氣炸'], oven: ['烤'], micro: ['微波'], steam: ['蒸'],
};
export const METHOD_VEG_VERB = {
  stove: ['清炒'], air: ['氣炸'], oven: ['烤'], micro: ['微波'], steam: ['蒸'],
};

// 食材 → 烹調類型
const KIND = {
  雞胸肉: 'chicken', 去皮雞腿肉: 'thigh', 豬里肌: 'pork', 牛肉片: 'beefSlice', 牛腱: 'shank',
  鮭魚: 'salmon', 鯖魚: 'mackerel', 鯛魚片: 'whiteFish', 蝦仁: 'shrimp', 花枝: 'squid',
  雞蛋: 'egg', 板豆腐: 'tofu', 毛豆仁: 'edamame', 水煮鮪魚罐: 'tuna', 豆乾: 'driedTofu', 天貝: 'tempeh',
  糙米飯: 'rice', 白飯: 'rice', 五穀飯: 'rice', 地瓜: 'sweetPotato', 馬鈴薯: 'potato', 燕麥片: 'oats',
  全麥吐司: 'toast', 蕎麥麵: 'noodle', 全麥義大利麵: 'pasta', 南瓜: 'pumpkin', 玉米: 'corn', 藜麥: 'quinoa', 冬粉: 'vermicelli',
  菠菜: 'leafy', 地瓜葉: 'leafy', 空心菜: 'leafy', 青江菜: 'leafy', 高麗菜: 'leafy', 大白菜: 'leafy',
  綠花椰菜: 'broccoli', 四季豆: 'firm', 秋葵: 'firm', 蘆筍: 'firm', 甜椒: 'firm', 櫛瓜: 'firm', 茄子: 'eggplant', 紅蘿蔔: 'firm',
  綜合菇類: 'mushroom', 番茄: 'raw', 小黃瓜: 'raw', 海帶芽: 'seaweed', 豆芽菜: 'sprout',
};

/* ---------- 蛋白質 ---------- */
const PROTEIN = {
  chicken: {
    prep: '雞胸肉用刀背拍鬆或片成 1.5 公分厚，以{season}醃 10 分鐘',
    stove: ['平底鍋中火熱 1 小匙油，雞胸每面煎 4–5 分鐘至金黃，關火加蓋燜 3 分鐘，切開中心不再粉紅即可', 13],
    air: ['氣炸鍋 180°C 預熱 3 分鐘，雞胸氣炸 12–14 分鐘，中途翻面一次', 17],
    oven: ['烤箱預熱 200°C，烤盤鋪烘焙紙，雞胸烤 18–20 分鐘', 25],
    micro: ['雞胸放耐熱盤加 1 大匙水、蓋微波蓋，600W 微波 3 分鐘，翻面再 2 分鐘，不開蓋燜 3 分鐘', 8],
    steam: ['雞胸放盤中，電鍋外鍋 1 杯水蒸至開關跳起，再燜 5 分鐘', 25],
  },
  thigh: {
    prep: '去皮雞腿肉用刀在筋上劃幾刀，以{season}醃 15 分鐘',
    stove: ['平底鍋不放油，雞腿肉面朝下中火煎 6 分鐘，翻面再煎 5 分鐘', 12],
    air: ['氣炸鍋 190°C 氣炸 15–18 分鐘，最後 3 分鐘翻面讓表面上色', 18],
    oven: ['烤箱預熱 210°C，烤 22–25 分鐘', 30],
    micro: ['加蓋 600W 微波 4 分鐘，翻面再 3 分鐘，燜 3 分鐘', 10],
    steam: ['雞腿肉放盤中加薑片，電鍋外鍋 1 杯水蒸至跳起', 25],
  },
  pork: {
    prep: '豬里肌切 1 公分厚片，斷筋後以{season}醃 10 分鐘',
    stove: ['中火熱鍋加少許油，每面煎 2–3 分鐘，起鍋前加 1 大匙水收汁', 7],
    air: ['氣炸鍋 180°C 氣炸 10–12 分鐘，中途翻面', 12],
    oven: ['烤箱預熱 200°C，烤 15 分鐘', 20],
    micro: ['加蓋 600W 微波 2 分鐘，翻面再 1.5 分鐘', 5],
    steam: ['肉片鋪盤，電鍋外鍋半杯水蒸至跳起', 15],
  },
  beefSlice: {
    prep: '牛肉片以{season}抓醃 5 分鐘',
    stove: ['大火熱鍋，牛肉片快炒 1–2 分鐘至八分熟即起鍋', 3],
    air: ['牛肉片攤平放氣炸鍋，180°C 氣炸 5–6 分鐘', 6],
    oven: ['烤箱預熱 220°C，牛肉片攤平烤 6–8 分鐘', 12],
    micro: ['牛肉片攤平加蓋，600W 微波 1.5–2 分鐘，中途翻動一次', 3],
    steam: ['牛肉片鋪在蔬菜上，電鍋外鍋半杯水蒸至跳起', 12],
  },
  shank: {
    prep: '牛腱整塊汆燙去血水，以{season}備用（建議前一晚滷好冷藏，吃前切片）',
    stove: ['湯鍋放牛腱與醬油、水（1:4）、蔥薑八角，小火滷 60 分鐘，關火浸泡 30 分鐘', 90],
    air: ['先滷或蒸熟後切片，氣炸鍋 180°C 加熱 4 分鐘讓表面微焦', 6],
    oven: ['先滷或蒸熟後切片，烤箱 200°C 回烤 6 分鐘', 10],
    micro: ['已滷好的牛腱切片加蓋，600W 微波 1.5 分鐘加熱', 2],
    steam: ['牛腱加醬油、水（1:3）與蔥薑入內鍋，電鍋外鍋 2 杯水蒸至跳起，再燜 20 分鐘', 80],
  },
  salmon: {
    prep: '鮭魚擦乾表面水分，撒{season}',
    stove: ['鮭魚皮面朝下放冷鍋（不放油），中小火煎 5 分鐘逼出油脂，翻面再 3 分鐘', 9],
    air: ['氣炸鍋 180°C 氣炸 10–12 分鐘，皮面朝上，不需翻面', 12],
    oven: ['烤箱預熱 200°C，皮面朝下烤 12–15 分鐘', 18],
    micro: ['鮭魚放盤中加少許水與薑絲，加蓋 600W 微波 2.5–3 分鐘', 4],
    steam: ['鮭魚加薑絲、蔥段，電鍋外鍋半杯水蒸至跳起', 15],
  },
  mackerel: {
    prep: '鯖魚退冰擦乾，皮面劃 2 刀（鯖魚本身有鹹度，{season}少量即可）',
    stove: ['平底鍋中火，皮面朝下煎 4 分鐘，翻面再 3 分鐘', 8],
    air: ['氣炸鍋 200°C，皮面朝上氣炸 10 分鐘', 10],
    oven: ['烤箱預熱 220°C，皮面朝上烤 12 分鐘', 16],
    micro: ['加蓋 600W 微波 2 分鐘（表皮不會酥脆，但最快）', 3],
    steam: ['鯖魚加薑絲，電鍋外鍋半杯水蒸至跳起', 15],
  },
  whiteFish: {
    prep: '鯛魚片擦乾，撒{season}，可加檸檬片去腥',
    stove: ['中火熱 1 小匙油，魚片每面煎 2–3 分鐘，不要一直翻動', 6],
    air: ['魚片放烘焙紙上，氣炸鍋 180°C 氣炸 8–10 分鐘', 10],
    oven: ['烤箱預熱 200°C，魚片包鋁箔紙烤 12 分鐘', 16],
    micro: ['魚片加薑絲、1 大匙米酒，加蓋 600W 微波 2–2.5 分鐘', 3],
    steam: ['魚片鋪薑絲蔥段，電鍋外鍋半杯水蒸至跳起', 15],
  },
  shrimp: {
    prep: '蝦仁開背去腸泥，加少許鹽與太白粉抓洗後擦乾，以{season}醃 5 分鐘',
    stove: ['熱鍋加油，大火炒蝦仁 2 分鐘至轉紅捲曲即起鍋', 3],
    air: ['蝦仁噴少許油，氣炸鍋 180°C 氣炸 6–8 分鐘', 8],
    oven: ['烤箱預熱 200°C，蝦仁攤平烤 8–10 分鐘', 14],
    micro: ['蝦仁攤平加蓋，600W 微波 1.5–2 分鐘至全部轉紅', 3],
    steam: ['蝦仁鋪盤，電鍋外鍋 1/3 杯水蒸至跳起', 10],
  },
  squid: {
    prep: '花枝切花刀後切片，以{season}醃 5 分鐘',
    stove: ['滾水汆燙 30 秒撈起，再以大火快炒 1 分鐘（煮太久會變硬）', 3],
    air: ['氣炸鍋 200°C 氣炸 6 分鐘', 6],
    oven: ['烤箱預熱 220°C，烤 8 分鐘', 12],
    micro: ['加蓋 600W 微波 1.5 分鐘', 2],
    steam: ['花枝鋪盤，電鍋外鍋 1/3 杯水蒸至跳起', 10],
  },
  egg: {
    prep: '雞蛋室溫回溫（{season}）',
    stove: ['水滾後放入雞蛋，中火煮 7 分鐘得溏心蛋、10 分鐘全熟，撈起泡冰水', 12],
    air: ['雞蛋直接放入氣炸鍋，150°C 氣炸 13 分鐘得溏心、16 分鐘全熟，取出泡冷水', 16],
    oven: ['蛋打入抹油的烤皿，烤箱 180°C 烤 12–15 分鐘做成烤蛋', 18],
    micro: ['蛋打入耐熱碗，用牙籤刺破蛋黃，加 1 大匙水、蓋上蓋子，600W 微波 50–60 秒（切勿整顆帶殼微波）', 2],
    steam: ['雞蛋 2 顆打散加 1.5 倍水過篩，電鍋外鍋 1 杯水、鍋蓋留縫蒸至跳起，即成蒸蛋', 18],
  },
  tofu: {
    prep: '板豆腐用廚房紙巾包住壓 10 分鐘去水，切 2 公分方塊，以{season}調味',
    stove: ['平底鍋中火加 1 小匙油，豆腐每面煎 2 分鐘至金黃', 8],
    air: ['豆腐塊噴少許油，氣炸鍋 200°C 氣炸 12–15 分鐘，中途翻動', 15],
    oven: ['烤箱預熱 200°C，豆腐塊烤 20 分鐘，中途翻面', 25],
    micro: ['豆腐加醬汁加蓋，600W 微波 2 分鐘', 3],
    steam: ['豆腐淋上醬汁，電鍋外鍋半杯水蒸至跳起', 15],
  },
  edamame: {
    prep: '毛豆仁洗淨，{season}',
    stove: ['滾水加 1 小匙鹽，毛豆仁煮 4–5 分鐘撈起', 6],
    air: ['毛豆仁拌少許油鹽，氣炸鍋 180°C 氣炸 8 分鐘', 8],
    oven: ['烤箱 200°C 烤 10 分鐘', 14],
    micro: ['毛豆仁加 2 大匙水加蓋，600W 微波 3 分鐘', 3],
    steam: ['毛豆仁放碗中，電鍋外鍋半杯水蒸至跳起', 12],
  },
  tuna: {
    prep: '水煮鮪魚罐瀝乾湯汁，{season}',
    stove: ['不需加熱；想吃熱的可與蔬菜一起小火拌炒 1 分鐘', 1],
    air: ['鮪魚拌少許起司或蛋液，放烤皿中氣炸鍋 170°C 6 分鐘做成焗烤', 6],
    oven: ['鮪魚拌蛋液放烤皿，烤箱 180°C 烤 10 分鐘', 14],
    micro: ['不需加熱，或加蓋 600W 微波 30 秒', 1],
    steam: ['不需加熱，可直接拌入其他食材', 0],
  },
  driedTofu: {
    prep: '豆乾切條，{season}',
    stove: ['熱鍋少油，豆乾中火煎炒 3 分鐘至表面微焦', 4],
    air: ['氣炸鍋 180°C 氣炸 8 分鐘', 8],
    oven: ['烤箱 200°C 烤 10 分鐘', 14],
    micro: ['加醬汁加蓋 600W 微波 1.5 分鐘', 2],
    steam: ['與醬汁一起放電鍋，外鍋半杯水蒸至跳起', 12],
  },
  tempeh: {
    prep: '天貝切 1 公分片，先蒸或燙 5 分鐘去苦味，以{season}醃 10 分鐘',
    stove: ['中火少油，每面煎 3 分鐘至金黃', 7],
    air: ['氣炸鍋 190°C 氣炸 10 分鐘，中途翻面', 10],
    oven: ['烤箱預熱 200°C，烤 15 分鐘', 20],
    micro: ['加蓋 600W 微波 2 分鐘', 3],
    steam: ['電鍋外鍋半杯水蒸至跳起後再淋醬', 12],
  },
};

/* ---------- 主食 ---------- */
const CARB = {
  rice: {
    stove: ['米洗淨，米：水 = 1 : 1.2（糙米 1 : 1.5，先泡 1 小時），大火煮滾轉最小火加蓋 15 分鐘（糙米 25 分鐘），關火燜 10 分鐘；或直接用現成白飯', 30],
    air: ['氣炸鍋不適合煮飯：建議用現成白飯或即食飯，加蓋微波 600W 2 分鐘加熱', 2],
    oven: ['烤箱不適合煮飯：建議用現成白飯或即食飯，加蓋微波 600W 2 分鐘加熱', 2],
    micro: ['米洗淨，米：水 = 1 : 1.3 放深碗，蓋上留縫，600W 微波 6 分鐘、200W 再 8 分鐘，燜 10 分鐘；或即食飯微波 2 分鐘', 24],
    steam: ['米洗淨，米：水 = 1 : 1（糙米 1 : 1.3，先泡 1 小時），電鍋外鍋 1 杯水，跳起後燜 10 分鐘', 35],
  },
  sweetPotato: {
    stove: ['地瓜洗淨帶皮切塊，水滾後蒸 15–20 分鐘至筷子可輕鬆插入', 20],
    air: ['地瓜洗淨帶皮，氣炸鍋 200°C 氣炸 25–30 分鐘（粗的需要 35 分鐘），中途翻面', 30],
    oven: ['地瓜包鋁箔紙，烤箱 200°C 烤 40–50 分鐘', 50],
    micro: ['地瓜洗淨、用濕紙巾包好，600W 微波 3 分鐘，翻面再 2–3 分鐘', 6],
    steam: ['地瓜切段放盤，電鍋外鍋 1.5 杯水蒸至跳起', 35],
  },
  potato: {
    stove: ['馬鈴薯去皮切塊，冷水下鍋加少許鹽，煮滾後再煮 12–15 分鐘', 18],
    air: ['馬鈴薯切塊拌少許油鹽，氣炸鍋 200°C 氣炸 18–20 分鐘，中途搖晃', 20],
    oven: ['馬鈴薯切塊拌油鹽，烤箱 210°C 烤 30–35 分鐘', 35],
    micro: ['馬鈴薯切塊加 2 大匙水加蓋，600W 微波 5–6 分鐘', 6],
    steam: ['馬鈴薯切塊，電鍋外鍋 1 杯水蒸至跳起', 25],
  },
  oats: {
    stove: ['燕麥加 2.5 倍水或牛奶，小火煮 3–5 分鐘並攪拌至濃稠', 5],
    air: ['燕麥加 1 顆蛋、半根香蕉壓泥拌勻，放烤皿氣炸鍋 170°C 12 分鐘做成燕麥烤餅', 12],
    oven: ['燕麥加蛋與香蕉泥拌勻，烤箱 180°C 烤 20 分鐘做成燕麥烤餅', 25],
    micro: ['燕麥加 2 倍牛奶或水放大碗，600W 微波 1.5–2 分鐘，中途攪拌（容易溢出，碗要大）', 2],
    steam: ['燕麥加 2 倍水放碗中，電鍋外鍋半杯水蒸至跳起', 12],
  },
  toast: {
    stove: ['平底鍋不放油，小火每面乾煎 1 分鐘至酥脆', 2],
    air: ['氣炸鍋 160°C 烤 3 分鐘', 3],
    oven: ['烤箱 200°C 烤 3–4 分鐘', 5],
    micro: ['微波會讓吐司變硬，建議直接吃或用小烤箱烤 3 分鐘', 0],
    steam: ['吐司可直接食用（若冷凍，電鍋外鍋 1/4 杯水蒸軟）', 5],
  },
  noodle: {
    stove: ['大鍋水滾後下麵，依包裝煮 4–5 分鐘，撈起沖冷水更 Q', 8],
    air: ['氣炸鍋不適合煮麵：用爐具或微波煮好後再搭配', 0],
    oven: ['烤箱不適合煮麵：用爐具或微波煮好後再搭配', 0],
    micro: ['麵條加滿水（需蓋過麵）放大碗，600W 微波 6–7 分鐘，瀝乾', 8],
    steam: ['麵條加水蓋過放內鍋，電鍋外鍋 1 杯水，跳起後瀝乾', 25],
  },
  pasta: {
    stove: ['大鍋水加 1 小匙鹽，滾後下麵煮 9–10 分鐘（依包裝時間減 1 分鐘），保留半碗煮麵水', 12],
    air: ['氣炸鍋不適合煮麵：用爐具煮好後，可拌料放烤皿以 180°C 焗烤 6 分鐘', 6],
    oven: ['先用爐具煮好麵，拌料放烤皿，烤箱 200°C 焗烤 10 分鐘', 12],
    micro: ['麵條折半放大碗加水蓋過、加少許鹽，600W 微波，時間為包裝時間 + 3 分鐘，中途攪拌', 13],
    steam: ['麵條折半加水蓋過放內鍋，電鍋外鍋 1.5 杯水，跳起後瀝乾', 30],
  },
  pumpkin: {
    stove: ['南瓜帶皮切塊，水滾後蒸 12–15 分鐘', 15],
    air: ['南瓜切塊拌少許油，氣炸鍋 190°C 氣炸 15 分鐘', 15],
    oven: ['南瓜切塊，烤箱 200°C 烤 25 分鐘', 25],
    micro: ['南瓜切塊加 1 大匙水加蓋，600W 微波 4–5 分鐘', 5],
    steam: ['南瓜切塊，電鍋外鍋 1 杯水蒸至跳起', 25],
  },
  corn: {
    stove: ['玉米冷水下鍋，水滾後再煮 8–10 分鐘', 12],
    air: ['玉米刷少許奶油或油，氣炸鍋 200°C 氣炸 12–15 分鐘', 15],
    oven: ['玉米包鋁箔紙，烤箱 200°C 烤 25 分鐘', 25],
    micro: ['玉米保留一層外皮或用保鮮膜包好，600W 微波 3–4 分鐘', 4],
    steam: ['玉米切段，電鍋外鍋 1 杯水蒸至跳起', 25],
  },
  quinoa: {
    stove: ['藜麥洗淨，藜麥：水 = 1 : 1.5，滾後轉小火加蓋 15 分鐘，燜 5 分鐘', 22],
    air: ['氣炸鍋不適合煮藜麥：可用爐具或電鍋煮', 0],
    oven: ['烤箱不適合煮藜麥：可用爐具或電鍋煮', 0],
    micro: ['藜麥：水 = 1 : 2 放大碗，蓋上留縫 600W 微波 6 分鐘，燜 5 分鐘', 11],
    steam: ['藜麥可和白米一起煮（米：藜麥 = 3 : 1，水多加 0.2 倍），電鍋外鍋 1 杯水', 35],
  },
  vermicelli: {
    stove: ['冬粉先泡冷水 10 分鐘，再下滾水煮 2 分鐘', 12],
    air: ['氣炸鍋不適合：冬粉泡軟後用微波或爐具處理', 0],
    oven: ['烤箱不適合：冬粉泡軟後用微波或爐具處理', 0],
    micro: ['冬粉泡軟後加水蓋過，600W 微波 2 分鐘', 12],
    steam: ['泡軟的冬粉鋪在盤底吸收其他食材的湯汁一起蒸', 12],
  },
};

/* ---------- 蔬菜 ---------- */
const VEG = {
  leafy: {
    stove: ['{veg}洗淨切段，熱鍋 1 小匙油爆香蒜末，大火快炒 1–2 分鐘，加少許鹽；或滾水加幾滴油汆燙 30–60 秒', 3],
    air: ['葉菜類不適合氣炸（會變乾）：建議改用微波或爐具汆燙'],
    oven: ['葉菜類不適合烘烤：建議改用微波或爐具汆燙'],
    micro: ['{veg}洗淨切段，放耐熱盤淋 1 大匙水與少許油，加蓋 600W 微波 1.5–2 分鐘', 2],
    steam: ['{veg}洗淨切段，鋪在主菜旁一起蒸，或外鍋 1/4 杯水單獨蒸', 8],
  },
  broccoli: {
    stove: ['{veg}切小朵，滾水加少許鹽燙 1.5–2 分鐘，撈起保持翠綠', 3],
    air: ['{veg}切小朵噴少許油撒鹽，氣炸鍋 180°C 氣炸 8–10 分鐘', 10],
    oven: ['{veg}拌橄欖油與鹽，烤箱 200°C 烤 15 分鐘', 15],
    micro: ['{veg}切小朵加 2 大匙水加蓋，600W 微波 2.5–3 分鐘', 3],
    steam: ['{veg}放盤中，電鍋外鍋 1/3 杯水蒸至跳起', 10],
  },
  firm: {
    stove: ['{veg}切段，熱鍋少油中火炒 3–4 分鐘，加少許水燜 1 分鐘', 5],
    air: ['{veg}切段拌少許油鹽，氣炸鍋 180°C 氣炸 8–10 分鐘', 10],
    oven: ['{veg}切段拌橄欖油、鹽、黑胡椒，烤箱 200°C 烤 15–18 分鐘', 18],
    micro: ['{veg}切段加 1 大匙水加蓋，600W 微波 2–3 分鐘', 3],
    steam: ['{veg}切段放盤中，電鍋外鍋 1/3 杯水蒸至跳起', 10],
  },
  eggplant: {
    stove: ['{veg}切段，先用少油煎軟（約 4 分鐘），再加醬汁拌炒', 6],
    air: ['{veg}切段噴油，氣炸鍋 180°C 氣炸 10 分鐘，可保持紫色', 10],
    oven: ['{veg}對半切劃格紋，刷油後烤箱 200°C 烤 20 分鐘', 20],
    micro: ['{veg}切段泡鹽水 3 分鐘，加蓋 600W 微波 3 分鐘，淋蒜泥醬油', 6],
    steam: ['{veg}切段，電鍋外鍋 1/2 杯水蒸至跳起，淋蒜泥醬油', 12],
  },
  mushroom: {
    stove: ['{veg}撕小朵，乾鍋中火煎炒 3 分鐘讓水分收乾出香氣，再加少許鹽', 4],
    air: ['{veg}拌少許油鹽，氣炸鍋 180°C 氣炸 8 分鐘', 8],
    oven: ['{veg}拌橄欖油，烤箱 200°C 烤 12 分鐘', 12],
    micro: ['{veg}加少許醬油加蓋，600W 微波 2 分鐘', 2],
    steam: ['{veg}和主菜一起蒸，吸收湯汁最美味', 10],
  },
  raw: {
    stove: ['{veg}洗淨切塊，直接生食或涼拌（少許鹽、醋、蒜末）', 2],
    air: ['{veg}洗淨切塊直接生食即可；番茄可對半切以 180°C 氣炸 8 分鐘', 0],
    oven: ['{veg}洗淨切塊直接生食即可；番茄可對半切烤 200°C 15 分鐘', 0],
    micro: ['{veg}洗淨切塊直接生食即可', 0],
    steam: ['{veg}洗淨切塊直接生食即可', 0],
  },
  seaweed: {
    stove: ['{veg}泡水 5 分鐘還原，滾水燙 10 秒，拌少許醋與香油', 6],
    air: ['{veg}泡水 5 分鐘還原後拌醋與香油（不需加熱）', 5],
    oven: ['{veg}泡水 5 分鐘還原後拌醋與香油（不需加熱）', 5],
    micro: ['{veg}泡水 5 分鐘還原後拌醋與香油（不需加熱）', 5],
    steam: ['{veg}泡水還原，放進湯裡一起蒸成海帶芽湯', 5],
  },
  sprout: {
    stove: ['{veg}洗淨，滾水燙 30 秒撈起，拌蒜末與少許醬油', 2],
    air: ['{veg}不適合氣炸：建議微波或汆燙'],
    oven: ['{veg}不適合烘烤：建議微波或汆燙'],
    micro: ['{veg}洗淨加蓋，600W 微波 1 分鐘', 1],
    steam: ['{veg}鋪在主菜下方一起蒸', 8],
  },
};

// 不適合的組合 → 改用的方法
const VEG_FALLBACK = { air: 'micro', oven: 'micro' };

const SEASONS = [
  { name: '鹽麴', text: '1 大匙鹽麴' },
  { name: '蒜香黑胡椒', text: '少許鹽、黑胡椒與 1 瓣蒜末' },
  { name: '日式醬燒', text: '1 大匙醬油、1 小匙味醂、少許薑泥' },
  { name: '檸檬香草', text: '少許鹽、檸檬汁與義式香料' },
  { name: '韓式辣醬', text: '1 小匙韓式辣醬、1 小匙醬油、少許蒜泥' },
  { name: '咖哩', text: '1 小匙咖哩粉、少許鹽' },
  { name: '椒鹽', text: '少許胡椒鹽與五香粉' },
  { name: '味噌', text: '1 小匙味噌、1 小匙米酒' },
];

const NO_COOK = { fruit: '洗淨切塊，飯後或當點心吃', dairy: '直接飲用／食用，可加入水果或燕麥', fat: '' };
const FAT_USE = { 橄欖油: '用於烹調或拌菜', 酪梨: '切片放在餐盤上，擠幾滴檸檬汁防止變黑', 綜合堅果: '撒在沙拉或優格上', 花生醬: '抹在吐司上或拌入燕麥' };

const pick = a => a[Math.floor(Math.random() * a.length)];

export const cookKind = name => KIND[name];
export const pickSeason = () => pick(SEASONS);

const STOVE_VERB = {
  chicken: '香煎', thigh: '香煎', pork: '煎', beefSlice: '炒', shank: '滷', salmon: '乾煎', mackerel: '煎',
  whiteFish: '煎', shrimp: '炒', squid: '炒', egg: '水煮', tofu: '香煎', edamame: '鹽水', tuna: '', driedTofu: '炒', tempeh: '煎',
};
/** 餐點名稱用的動詞，要和食譜實際做法一致 */
export function proteinVerb(name, method) {
  const k = KIND[name];
  if (k === 'tuna') return method === 'air' || method === 'oven' ? '焗烤' : '';
  if (k === 'egg') return { stove: '水煮', air: '氣炸', oven: '烤', micro: '微波', steam: '蒸' }[method];
  if (method === 'stove') return STOVE_VERB[k] ?? '煎';
  return METHOD_VERB[method][0];
}

/** 蔬菜的動詞：爐具時花椰菜、豆芽、海帶芽用燙的，其他用炒的 */
export function vegVerb(names, method) {
  if (!names.every(n => vegSuits(n, method))) return '';
  if (method === 'stove') return names.some(n => ['broccoli', 'sprout', 'seaweed'].includes(KIND[n])) ? '汆燙' : '清炒';
  return METHOD_VEG_VERB[method][0];
}

/** 這種蔬菜能不能用這個方法煮（不行的話食譜會改用微波） */
export function vegSuits(name, method) {
  const e = VEG[KIND[name]]?.[method];
  return !!e && e.length >= 2 && e[1] > 0;
}

/**
 * 產生食譜
 * parts：食材搭配的食材（含 group, name, unit, qty）
 * method：烹煮方式
 * season：調味（可選，預設隨機）
 */
export function buildRecipe(parts, method, season = pick(SEASONS)) {
  const steps = [];
  const notes = [];
  let total = 0, longest = 0;
  const add = (text, min = 0, tag = '') => {
    steps.push({ text, min, tag });
    total += min;
    longest = Math.max(longest, min);
  };
  const protein = parts.find(p => p.group === 'protein');
  const carb = parts.find(p => p.group === 'carb');
  const vegs = parts.filter(p => p.group === 'veg');

  // 1. 備料
  if (protein && PROTEIN[KIND[protein.name]]) {
    add(PROTEIN[KIND[protein.name]].prep.replace('{season}', season.text), 5, '備料');
  }
  if (vegs.length) add(`${vegs.map(v => v.name).join('、')}洗淨，瀝乾備用`, 3, '備料');

  // 2. 主食（通常最久，先做）
  if (carb) {
    const c = CARB[KIND[carb.name]];
    if (c) {
      let [text, min] = c[method];
      if (!min && method !== 'stove' && method !== 'micro') {
        notes.push(`${carb.name}不適合用${METHODS[method].name}，已改用微波爐`);
        [text, min] = c.micro;
      }
      add(`${carb.name}：${text}`, min, '主食');
    }
  }

  // 3. 蛋白質
  if (protein) {
    const p = PROTEIN[KIND[protein.name]];
    if (p) add(`${protein.name}：${p[method][0]}`, p[method][1], '主菜');
  }

  // 4. 蔬菜
  vegs.forEach(v => {
    const table = VEG[KIND[v.name]];
    if (!table) return;
    let entry = table[method];
    if (entry.length < 2) { // 不適合的方法 → 改用替代
      notes.push(entry[0].replace('{veg}', v.name));
      entry = table[VEG_FALLBACK[method] || 'micro'];
    }
    add(`${v.name}：${entry[0].replace(/\{veg\}/g, v.name)}`, entry[1], '配菜');
  });

  // 5. 其他
  parts.filter(p => ['fruit', 'dairy', 'fat'].includes(p.group)).forEach(p => {
    const t = p.group === 'fat' ? FAT_USE[p.name] : NO_COOK[p.group];
    if (t) add(`${p.name}：${t}`, 1, '其他');
  });

  add('全部裝盤：主食、主菜與蔬菜各佔約 1/4、1/4、1/2（餐盤法），趁熱享用', 1, '完成');

  // 可同時進行：總時間 ≈ 最長的步驟 + 其他步驟的一半
  const est = Math.round(longest + (total - longest) * 0.4);
  const tips = {
    stove: '不沾鍋可以少油；肉類煎好靜置 3 分鐘再切，肉汁不會流失。',
    air: '氣炸鍋不要放太滿，食材平鋪不重疊才會均勻酥脆；預熱 3 分鐘效果更好。',
    oven: '烤盤鋪烘焙紙方便清理；不同食材時間不同，可以分批放入同一個烤箱。',
    micro: '微波一定要加蓋或包保鮮膜（留縫）保持水分；600W 為準，1000W 的時間約 × 0.6。',
    steam: '電鍋可以疊放：主食放底層、主菜和蔬菜放蒸架上，一次完成整餐。',
  };
  return { method, season: season.name, steps, notes, minutes: Math.max(5, est), tip: tips[method] };
}
