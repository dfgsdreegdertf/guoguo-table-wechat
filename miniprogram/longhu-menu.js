// Regional categories are editorial suggestions, not a live delivery inventory.
module.exports = function buildLocalGuide(catalog) {
  const rows = [
    ['beef-hulatang', '牛肉胡辣汤', 'porridge', '胡椒香浓，可备注少胡椒、不放香菜', 'henan-crispy-pork-soup', false, '微辣'],
    ['liangcan', '豆腐脑两掺', 'porridge', '豆腐脑与胡辣汤搭配，热乎早餐', 'henan-pan-tofu', false, '微辣'],
    ['tofu-pudding', '咸豆腐脑', 'porridge', '嫩豆腐脑配咸鲜卤汁', 'henan-pan-tofu'],
    ['soymilk', '原味豆浆', 'other-treat', '热豆浆，可选糖量与温度', 'mixue-boba', false],
    ['youtiao', '现炸油条', 'bun', '酥脆油条，搭配豆浆或胡辣汤', 'henan-pork-pie'],
    ['egg-pancake', '鸡蛋灌饼', 'bun', '鸡蛋灌入薄饼，蔬菜与酱料可备注', 'henan-vegetable-pancake'],
    ['jianbing', '杂粮煎饼', 'bun', '杂粮面饼配鸡蛋与薄脆', 'henan-vegetable-pancake'],
    ['xiaolongbao', '鲜肉小笼包', 'bun', '小笼包热蒸出笼，肉馅咸鲜', 'kaifeng-soup-buns'],
    ['huangmen', '黄焖鸡米饭', 'rice', '鸡块、土豆与青椒焖香，搭白米饭', 'mushroom-rice'],
    ['eggplant-rice', '肉末茄子盖饭', 'rice', '软茄子裹肉末酱汁，配一份米饭', 'home-braised-eggplant'],
    ['beef-rice', '黑椒牛柳盖饭', 'rice', '黑椒牛柳配热米饭，酱汁浓郁', 'home-pepper-beef'],
    ['tomato-egg-rice', '番茄鸡蛋盖饭', 'rice', '番茄酸甜、鸡蛋嫩滑，果果甜口备选', 'tomato', true],
    ['pork-rice', '把子肉米饭', 'rice', '酱香把子肉搭米饭，可备注少肥肉', 'mao-pork'],
    ['chicken-cutlet-rice', '酥脆鸡排饭', 'rice', '香酥鸡排配米饭，可备注酱汁分装', 'fried-eight-chicken'],
    ['lamb-huimian', '羊肉烩面', 'noodle', '宽烩面配羊肉汤，香菜单独选', 'henan-huimian'],
    ['beef-lamian', '牛肉拉面', 'noodle', '筋道面条配牛肉汤，清汤也暖胃', 'noodles'],
    ['knife-noodle', '肉臊刀削面', 'noodle', '刀削面配肉臊，宽厚面片有嚼劲', 'henan-huimian'],
    ['fried-noodle', '鸡蛋炒面', 'noodle', '鸡蛋、蔬菜和面条旺火快炒', 'henan-steamed-noodles'],
    ['luosifen', '柳州螺蛳粉', 'rice-noodle', '酸笋、腐竹与米粉，可备注酸笋分装', 'hot-sour-glass-noodles', false, '微辣'],
    ['potato-noodle', '砂锅土豆粉', 'rice-noodle', '土豆粉软滑，配蔬菜与砂锅汤底', 'tomato-beef-rice-noodles'],
    ['guoqiao-mixian', '过桥米线', 'rice-noodle', '热汤米线，荤素配料可在留言说明', 'tomato-beef-rice-noodles'],
    ['sour-fish-noodle', '酸菜鱼米线', 'rice-noodle', '酸菜与鱼片配米线，酸香开胃', 'tomato-beef-rice-noodles', false, '微辣'],
    ['suantang-mala', '酸汤麻辣烫', 'mala', '酸汤底配丸子蔬菜，可选辣度', 'tomato-mala', false, '微辣'],
    ['maocai', '川味冒菜', 'mala', '荤素同冒，红汤与香料浓香', 'mala', false, '中辣'],
    ['xiangguo', '麻辣香锅', 'mala', '荤素干香炒制，食材偏好写进留言', 'sesame-mala', false, '中辣'],
    ['chicken-burger', '香辣鸡腿堡', 'bun', '鸡腿肉配汉堡胚，酱料可备注', 'fried-eight-chicken', false, '微辣'],
    ['beef-burger', '芝士牛肉堡', 'bun', '牛肉饼配芝士，芝士香浓', 'home-pepper-beef'],
    ['fried-chicken', '韩式甜辣炸鸡', 'home', '炸鸡裹甜辣酱，甜口微辣', 'wings', true, '微辣'],
    ['chicken-nuggets', '黄金鸡块', 'home', '外酥里嫩，适合搭配番茄酱', 'home-crispy-pork'],
    ['fries', '薯条', 'home', '细薯条炸至酥香，可备注少盐', 'home-earth-three'],
    ['pizza', '芝士培根披萨', 'bun', '芝士配培根，尺寸与口味可留言', 'henan-pork-pie'],
    ['lamb-skewer', '孜然羊肉串', 'home', '羊肉串配孜然，可备注少辣', 'scallion-lamb', false, '微辣'],
    ['beef-skewer', '黑椒牛肉串', 'home', '牛肉串带黑椒香，现烤风味', 'home-pepper-beef', false, '微辣'],
    ['grilled-wings', '蜜汁烤鸡翅', 'home', '鸡翅刷蜜汁烤制，甜口备选', 'home-honey-wings', true],
    ['grilled-sausage', '蜜汁烤肠', 'home', '烤肠外皮微脆，蜜汁带甜', 'claypot-rice', true],
    ['grilled-corn', '甜玉米串', 'home', '甜玉米烤香，可备注不刷辣椒', 'sweet-potato-grain-rice', true],
    ['grilled-mushroom', '蒜蓉金针菇', 'home', '金针菇配蒜蓉，可备注少油', 'home-garlic-broccoli'],
    ['dapanji', '大盘鸡拌面', 'noodle', '鸡块土豆配宽面，酱汁浓香', 'henan-huimian', false, '微辣'],
    ['fish-pot', '酸菜鱼配米饭', 'rice', '酸菜鱼片配米饭，鱼刺请留意', 'home-tomato-brisket', false, '微辣'],
    ['dry-pot-cauliflower', '干锅花菜', 'home', '花菜炒至干香，下饭备选', 'home-garlic-broccoli', false, '微辣'],
    ['garlic-cabbage', '蒜蓉生菜', 'home', '清爽蔬菜配蒜香，可备注少油', 'home-garlic-broccoli']
  ];
  const stock = new Map(catalog.map(item => [item.id, item]));
  const additions = rows.map(([id, name, group, description, photo, sweet = false, spice = '不辣']) => ({
    id: 'lh-' + id, name, group, description, sweet, spice, badge: '龙湖备选',
    image: stock.get(photo)?.image || '', imageNote: '同类餐品示意'
  }));
  const categories = [
    {id: 'breakfast', label: '早餐粥铺', items: ['lh-beef-hulatang','lh-liangcan','lh-tofu-pudding','lh-soymilk','lh-youtiao','lh-egg-pancake','lh-jianbing','lh-xiaolongbao','pumpkin-millet-congee','century-egg-congee','porridge-purple-rice']},
    {id: 'rice-meal', label: '米饭快餐', items: ['lh-huangmen','lh-eggplant-rice','lh-beef-rice','lh-tomato-egg-rice','lh-pork-rice','lh-chicken-cutlet-rice','braised-pork-rice','rice-teriyaki-chicken','rice-curry-beef','rice-omelette','friedrice','egg-fried-rice']},
    {id: 'noodle-meal', label: '烩面面食', items: ['lh-lamb-huimian','lh-beef-lamian','lh-knife-noodle','lh-fried-noodle','lh-dapanji','henan-huimian','henan-steamed-noodles','chongqing-noodles','noodle-oil-splash','wonton','dandan','tomato-noodles']},
    {id: 'rice-noodle-meal', label: '米线粉面', items: ['lh-luosifen','lh-potato-noodle','lh-guoqiao-mixian','lh-sour-fish-noodle','changsha-rice-noodles','hot-sour-glass-noodles','tomato-beef-rice-noodles']},
    {id: 'mala-meal', label: '麻辣烫冒菜', items: ['lh-suantang-mala','lh-maocai','lh-xiangguo','mala','bone-broth-mala','tomato-mala','sesame-mala']},
    {id: 'fast-food', label: '汉堡炸鸡', items: ['lh-chicken-burger','lh-beef-burger','lh-fried-chicken','lh-chicken-nuggets','lh-fries','lh-pizza','home-honey-wings','home-crispy-pork']},
    {id: 'barbecue', label: '烧烤夜宵', items: ['lh-lamb-skewer','lh-beef-skewer','lh-grilled-wings','lh-grilled-sausage','lh-grilled-corn','lh-grilled-mushroom','henan-fried-jelly','henan-pork-pie']},
    {id: 'home-meal', label: '家常炒菜', items: ['lh-fish-pot','lh-dry-pot-cauliflower','lh-garlic-cabbage','chili-pork','beef','yuxiang','kungpao','guobao','pork','tomato','home-sweet-ribs','home-earth-three']},
    {id: 'drinks-treats', label: '饮品甜品', items: catalog.filter(item => ['fruit-tea','milk-tea','ice-cream','other-treat','dessert'].includes(item.group)).map(item => item.id)}
  ];
  return {catalog: additions, guide: {categories, checkedAt: '2026-11-30',
    description: '参考龙湖镇（南龙湖）周边公开餐饮类型整理。餐品为点餐备选，非商家实时菜单；配送、营业与价格以外卖平台为准。',
    sources: [
      {id: 'breakfast', label: '高德地图 · 华南城胡辣汤餐饮信息', url: 'https://www.amap.com/place/B0FFHID71O'},
      {id: 'henan', label: '高德地图 · 南龙湖豫菜餐饮信息', url: 'https://ditu.amap.com/place/B0FFIDO6NF'},
      {id: 'mala', label: '城市吧 · 龙湖经一路麻辣烫信息', url: 'https://zz.city8.com/cater/85fiom7cdgfnb09fcf'},
      {id: 'barbecue', label: '携程 · 龙湖烧烤餐饮信息', url: 'https://you.ctrip.com/yougourmet/restdetail/xinzheng2264/122965754.html'},
      {id: 'tea', label: '携程 · 龙湖锦艺城茶饮信息', url: 'https://gs.ctrip.com/html5/you/foods/fooddetail/2264/131850199.html'},
      {id: 'categories', label: '大众点评 · 新郑商圈餐饮分类', url: 'https://m.dianping.com/sitemap/c1209c10'},
      {id: 'campus', label: '安居客 · 龙湖校区餐饮档口公开信息', url: 'https://zz.sydc.anjuke.com/sp-zu/7611298098/'}
    ]}};
};
