const foods = {
  hunan: [
    ['hunan-smoked-tofu', '香干炒腊肉', '烟熏腊肉和香干同炒', '微辣'],
    ['hunan-perilla-snails', '紫苏炒田螺', '紫苏提香，咸鲜微辣', '微辣'],
    ['hunan-crayfish', '长沙口味虾', '红汤小龙虾，香辣入味', '中辣'],
    ['hunan-stir-fried-chicken', '湘式小炒鸡', '鸡块和青红椒旺火快炒', '中辣'],
    ['hunan-steamed-ribs', '剁椒蒸排骨', '排骨蒸得软嫩，剁椒鲜辣', '微辣'],
    ['hunan-fried-eggs', '豆豉辣椒荷包蛋', '焦边荷包蛋吸饱豆豉汁', '微辣'],
    ['hunan-steamed-eggplant', '剁椒蒸茄子', '茄子软糯，蒜香鲜辣', '微辣'],
    ['hunan-sugar-cakes', '长沙糖油粑粑', '焦糖裹着软糯的糯米团', '', true],
    ['hunan-chicken-gizzards', '酸萝卜炒鸡杂', '脆鸡杂配酸萝卜，酸辣下饭', '中辣']
  ],
  sichuan: [
    ['sichuan-pickled-fish', '酸菜鱼', '鱼片嫩滑，酸汤开胃', '微辣'],
    ['sichuan-maoxuewang', '毛血旺', '鸭血、毛肚和豆芽同煮', '中辣'],
    ['sichuan-green-beans', '干煸四季豆', '四季豆煸香，拌肉末和芽菜', '微辣'],
    ['sichuan-eggplant', '鱼香茄子', '茄子裹着酸甜微辣的鱼香汁', '微辣', true],
    ['sichuan-sweet-noodles', '成都甜水面', '粗面有嚼劲，甜咸带辣', '微辣', true],
    ['sichuan-maocai', '成都冒菜', '蔬菜和肉片浸在麻辣红汤里', '中辣'],
    ['sichuan-smoked-duck', '樟茶鸭', '鸭皮酥香，带茶叶烟熏香'],
    ['sichuan-shredded-chicken', '凉拌鸡丝', '手撕鸡丝拌红油和芝麻', '微辣'],
    ['sichuan-chicken-gizzards', '酸辣鸡杂', '泡椒和脆嫩鸡杂一起快炒', '中辣']
  ],
  henan: [
    ['henan-carp-noodles', '黄河鲤鱼焙面', '糖醋鲤鱼铺上细脆炸面', '', true],
    ['henan-pan-tofu', '锅贴豆腐', '豆腐贴锅煎至焦黄，内里柔嫩'],
    ['henan-fried-jelly', '开封炒凉粉', '凉粉煎出锅巴，蒜香浓', '微辣'],
    ['henan-crispy-pork-soup', '河南蒸酥肉', '炸酥肉上锅蒸软，汤汁鲜香'],
    ['henan-braised-lamb', '河南红焖羊肉', '羊肉焖到软嫩，酱香浓', '微辣'],
    ['henan-pork-pie', '河南肉盒', '炸面皮酥脆，肉馅鲜香'],
    ['henan-sliced-beef', '白切牛肉', '薄切牛肉，清鲜有嚼劲']
  ],
  shandong: [
    ['shandong-sweet-sour-carp', '鲁式糖醋鲤鱼', '炸鲤鱼外酥，糖醋汁酸甜', '', true],
    ['shandong-braised-prawns', '油焖大虾', '大虾油亮鲜甜，虾汁浓郁', '', true],
    ['shandong-sauced-chicken', '酱爆鸡丁', '鸡丁裹甜面酱，咸香回甜', '', true],
    ['shandong-scallion-tofu', '葱烧豆腐', '嫩豆腐吸饱葱香酱汁'],
    ['shandong-mushu-pork', '木须肉', '鸡蛋、木耳和肉片同炒']
  ],
  canton: [
    ['canton-pineapple-pork', '菠萝咕噜肉', '酥肉配菠萝，果香酸甜', '', true],
    ['canton-claypot-eel', '啫啫黄鳝煲', '黄鳝在砂锅里煲出焦香'],
    ['canton-baby-cabbage', '上汤娃娃菜', '嫩菜叶泡在鲜汤里'],
    ['canton-steamed-scallops', '蒜蓉粉丝蒸扇贝', '粉丝接住扇贝鲜汁，蒜香浓'],
    ['canton-fried-crab', '避风塘炒蟹', '炒蟹裹着金黄蒜酥', '微辣']
  ],
  jiangsu: [
    ['jiangsu-sizzling-eel', '响油鳝糊', '细鳝丝淋热油，葱蒜香浓'],
    ['jiangsu-salted-goose', '扬州盐水鹅', '鹅肉紧实，清鲜咸香'],
    ['jiangsu-steamed-crab', '清蒸大闸蟹', '清蒸保留蟹肉的鲜甜'],
    ['jiangsu-three-duck-soup', '三套鸭', '套鸭慢炖，汤浓肉酥'],
    ['jiangsu-braised-meatballs', '红烧狮子头', '肉丸软嫩，酱汁微甜', '', true]
  ],
  zhejiang: [
    ['zhejiang-seaweed-pork', '苔菜小方烤', '小块猪肉带海苔香，咸甜适口', '', true],
    ['zhejiang-fava-beans', '雪菜豆瓣酥', '豆瓣绵软，雪菜咸鲜'],
    ['zhejiang-scallion-wrap', '杭州葱包桧', '薄饼包油条和葱，煎得焦脆'],
    ['zhejiang-water-bamboo', '油焖茭白', '茭白清甜，裹咸甜酱汁', '', true],
    ['zhejiang-eel', '咸肉蒸河鳗', '咸肉衬出鳗鱼的鲜香']
  ],
  fujian: [
    ['fujian-red-yeast-pork', '红糟肉', '红糟腌出的柔和酒香'],
    ['fujian-oyster-congee', '海蛎粥', '海蛎和米粥同煮，清鲜暖胃'],
    ['fujian-sweet-soup', '银耳百合甜汤', '银耳软糯，百合清甜', '', true],
    ['fujian-ginger-duck', '姜母鸭', '老姜和鸭肉同煲，香气浓'],
    ['fujian-taro', '福州芋泥', '芋头绵密，温热香甜', '', true]
  ],
  anhui: [
    ['anhui-pancake', '绩溪挞馃', '薄饼烙香，内馅扎实'],
    ['anhui-ham-tofu', '火腿蒸臭豆腐', '火腿提鲜，豆腐软嫩'],
    ['anhui-hotchpotch', '李鸿章杂烩', '多种食材同煨，汤汁鲜浓'],
    ['anhui-bamboo-pork', '徽州笋干烧肉', '笋干吸汁，五花肉软糯'],
    ['anhui-roast-duck', '芜湖红皮烤鸭', '红亮鸭皮，肉香足']
  ],
  home: [
    ['home-earth-three', '地三鲜', '茄子、土豆和青椒拌饭很香'],
    ['home-honey-wings', '蜜汁鸡翅', '鸡翅裹亮亮的蜂蜜酱', '', true],
    ['home-sweet-ribs', '糖醋排骨', '排骨裹酸甜汁，果果的下饭菜', '', true],
    ['home-pepper-beef', '黑椒牛柳', '牛柳滑嫩，带黑胡椒香'],
    ['home-crispy-pork', '小酥肉', '肉条炸得蓬松酥脆'],
    ['home-garlic-broccoli', '蒜蓉西兰花', '西兰花脆绿，蒜香清爽'],
    ['home-braised-eggplant', '红烧茄子', '茄子软糯，酱汁下饭'],
    ['home-celery-tofu-pork', '芹菜香干炒肉', '芹菜脆，香干和肉丝咸香'],
    ['home-beef-potato', '土豆牛肉煲', '土豆炖软，牛肉入味'],
    ['home-tomato-brisket', '西红柿牛腩', '牛腩软嫩，汤汁酸甜', '', true]
  ],
  rice: [
    ['rice-omelette', '蛋包饭', '软嫩蛋皮包住番茄炒饭', '', true],
    ['rice-teriyaki-chicken', '照烧鸡腿饭', '甜咸照烧汁浇嫩鸡腿饭', '', true],
    ['rice-curry-beef', '咖喱牛肉饭', '咖喱、土豆和牛肉拌饭']
  ],
  noodle: [['noodle-oil-splash', '油泼面', '热油激出辣椒蒜末香', '微辣']],
  bun: [['bun-shrimp-dumpling', '虾仁蒸饺', '薄皮鲜虾馅，蒸着吃清甜']],
  porridge: [['porridge-purple-rice', '紫米八宝粥', '紫米和杂豆煮得绵甜', '', true]],
  dessert: [
    ['dessert-mango-sago', '椰奶芒果西米露', '椰奶香、芒果甜，西米滑溜', '', true],
    ['dessert-caramel-flan', '焦糖布丁', '焦糖微苦衬出奶蛋香', '', true]
  ],
  'ice-cream': [
    ['dessert-strawberry-froyo', '草莓酸奶冰淇淋', '草莓酸甜，带清爽酸奶香', '', true],
    ['dessert-cookie-sundae', '奥利奥巧克力圣代', '巧克力酱和饼干碎配冰淇淋', '', true]
  ]
};

const branded = {
  '蜜雪冰城': [
    ['mixue-lemon', '冰鲜柠檬水', 'fruit-tea', '鲜柠檬冰饮'],
    ['mixue-strawberry', '草莓摇摇奶昔', 'other-treat', '草莓果味奶昔'],
    ['mixue-boba', '珍珠奶茶', 'milk-tea', '经典奶茶配珍珠'],
    ['mixue-passionfruit', '满杯百香果', 'fruit-tea', '百香果冰饮'],
    ['mixue-sundae', '草莓雪王大圣代', 'ice-cream', '冰淇淋配草莓酱']
  ],
  '茶百道': [
    ['chabaidao-mango', '杨枝甘露', 'fruit-tea', '芒果、椰乳和西柚'],
    ['chabaidao-watermelon', '西瓜啵啵', 'fruit-tea', '西瓜果茶配脆啵啵'],
    ['chabaidao-grape', '青提茉莉', 'fruit-tea', '青提和茉莉茶香'],
    ['chabaidao-grape-milk', '阳光青提冰奶', 'other-treat', '青提果香配冰奶'],
    ['chabaidao-guava', '粉上芭乐提', 'fruit-tea', '粉芭乐的清甜果香']
  ],
  '喜茶': [
    ['heytea-grape', '多肉葡萄', 'fruit-tea', '葡萄果肉和茶香'],
    ['heytea-peach-plum', '多肉桃李', 'fruit-tea', '桃子和李子酸甜相配'],
    ['heytea-strawberry', '芝芝莓莓', 'fruit-tea', '草莓茶配芝士奶盖'],
    ['heytea-brown-sugar', '烤黑糖波波牛乳', 'milk-tea', '黑糖波波搭牛乳'],
    ['heytea-peach', '芝芝桃桃', 'fruit-tea', '桃子果肉配芝士奶盖']
  ],
  '霸王茶姬': [
    ['chagee-jasmine', '伯牙绝弦', 'milk-tea', '茉莉鲜奶茶'],
    ['chagee-rice', '青青糯山', 'milk-tea', '糯香绿茶鲜奶茶'],
    ['chagee-osmanthus', '桂馥兰香', 'milk-tea', '桂花香鲜奶茶'],
    ['chagee-oolong', '花田乌龙', 'milk-tea', '花香乌龙鲜奶茶'],
    ['chagee-black', '万里木兰', 'milk-tea', '红茶底鲜奶茶']
  ],
  '古茗': [
    ['guming-grape', '超A芝士葡萄', 'fruit-tea', '葡萄果肉配芝士奶盖'],
    ['guming-peach', '超A芝士桃桃', 'fruit-tea', '桃子果肉配芝士奶盖'],
    ['guming-waxberry', '满杯杨梅', 'fruit-tea', '杨梅的酸甜果香'],
    ['guming-lemon', '一颗香水柠', 'fruit-tea', '香水柠檬茶'],
    ['guming-jasmine', '云岭茉莉白', 'milk-tea', '茉莉轻乳茶']
  ],
  '奈雪的茶': [
    ['nayuki-olive', '霸气玉油柑', 'fruit-tea', '先微涩，后回甘'],
    ['nayuki-grape', '霸气芝士葡萄', 'fruit-tea', '葡萄茶配芝士奶盖'],
    ['nayuki-strawberry', '霸气芝士草莓', 'fruit-tea', '草莓茶配芝士奶盖'],
    ['nayuki-oolong', '鸭屎香宝藏茶', 'milk-tea', '乌龙花香和奶香'],
    ['nayuki-avocado', '超能牛油果酸奶昔', 'other-treat', '牛油果和酸奶搅打']
  ]
};

const dishPhoto = id => `/assets/${id}.jpg`;
const catalog = Object.entries(foods).flatMap(([group, items]) =>
  items.map(([id, name, description, spice, sweet = false]) => ({
    id, name, group, description, spice: spice || '不辣', sweet, image: dishPhoto(id)
  }))
);

for (const [brand, items] of Object.entries(branded)) {
  for (const [id, name, group, description] of items) {
    catalog.push({id, name, group, brand, description, sweet: true, image: dishPhoto(id)});
  }
}

module.exports = {catalog, brands: Object.keys(branded)};
