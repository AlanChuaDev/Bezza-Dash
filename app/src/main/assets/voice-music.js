/* 歌星 / 歌名词库 + 点歌纠错（语音点歌用）
   · 手机系统的语音识别（zh-CN）常把粤语 / 英文 / 马来文的名字听成同音字：邓紫棋 → 邓子琪、林俊杰 → 林俊洁、Taylor Swift → 泰勒斯威夫特
   · VoiceMusic.fixQuery(「听到的歌手 + 歌名」) 把它改回词库里的写法；没把握就不改（宁可不改也不乱改）
   · 词库数据（歌星、歌、别名、常见听错写法、汉字拼音表）在下面 DATA 之间，由脚本生成；格式见 DATA 前的说明
   · 自学：用户点「不对？」→ 记下「听到的 → 不改」；点「我说的其实是…」→ 记下「听到的 → 正确歌手」，下次直接套用（存在 store 的 musicFix）*/
(function (root) {
  'use strict';
  /* DATA 格式：每行「主名|别名,别名|听错1,听错2|歌1,歌2~歌2别名」；#hk #tw #my #cn #en 开头的行 = 以下是哪个地区（偏向词按地区挑热门） */
  //#DATA-BEGIN
  var RAW = `
#hk
张学友|Jacky Cheung,学友,歌神|张学优,张雪友,章学友,张学又|吻别,一千个伤心的理由,李香兰,每天爱你多一些,心如刀割,祝福,她来听我的演唱会,情网,你好吗,只想一生跟你走,月半弯,饿狼传说,遥远的她,偷故事的人,如果这都不算爱
陈奕迅|Eason Chan,Eason,E神|陈一讯,陈亦迅,成奕迅,陈义迅,陈逸迅|十年,富士山下,浮夸,好久不见,K歌之王,爱情转移,红玫瑰,孤勇者,淘汰,最佳损友,单车,明年今日,陪你度过漫长岁月,不要说话,你的背包,Shall We Talk,稳稳的幸福,岁月如歌,黑择明,从前现在,我们
谢霆锋|Nicholas Tse,Nic|谢廷锋,谢庭锋|黄种人,活着Viva,玩火,非常爱非常憾,因你而在,狂
郑秀文|Sammi Cheng,Sammi,Sam姐|郑秀稳,正秀文|终身美丽,值得,眼色,Come Come Closer,大热,陪我到最后,我不会唱歌,不爱我就别误我
王菲|Faye Wong,Faye,天后|王非,汪菲,旺菲|红豆,容易受伤的女人,传奇,我愿意,清风徐来,执迷不悔,约定,梦中人,匆匆,暗涌,偏爱,人间,开到荼蘼,流年,色即是空,彼岸花,因为爱情,当爱已成往事
张国荣|Leslie Cheung,哥哥,Leslie|张国容,章国荣|倩女幽魂,风继续吹,Monica,当爱已成往事,我,为你钟情,沉默是金,共你永恒,有谁共鸣,Stand Up,最爱,拒绝再玩
梅艳芳|Anita Mui,Anita,梅姐|梅燕芳,没艳芳|女人花,似水流年,坏女孩,妖红,胭脂扣,心债,亲密爱人,梦伴,床前明月光,夕阳之歌,烈焰红唇
刘德华|Andy Lau,Andy,华仔|刘得华,留德华,刘德花|忘情水,中国人,冰雨,笨小孩,今天,男人哭吧不是罪,天意,爱你一万年,真永远,友谊之光,一起走过的日子,谢谢你的爱1999~谢谢你的爱,恭喜发财,我和我追逐的梦,来生缘,练习,孤星泪
郭富城|Aaron Kwok,Aaron,城城|郭富诚,国富城,郭福城|对你爱不完,我是不是该安静的走开,命中注定,爱的呼唤,动起来,狂野之城,倾城,吻别,忘记你我做不到,今天你要嫁给我
黎明|Leon Lai,Leon|黎名,李明|情深说话,今生今世,我的亲爱,对不起我爱你,夜夜夜夜,哪个女孩,不让我的眼泪陪我过夜,今夜你会不会来,我来自北京
林忆莲|Sandy Lam,Sandy|林一莲,林忆连,林意莲|为你我受冷风吹,至少还有你,伤痕,铿锵玫瑰,蝴蝶,爱上一个不回家的人,不如跳舞,夜曲,野花,我们的歌
陈慧娴|Priscilla Chan,慧娴|陈惠娴,陈慧贤|千千阙歌,飘雪,红茶馆,人生何处不相逢,归来吧,逝去的诺言,跳舞街,夜机,flower
容祖儿|Joey Yung,Joey,祖儿|容祖二,荣祖儿,融祖儿|挥着翅膀的女孩,我的骄傲,小小,天大地大,心淡,爱一个人,至少还有你,心外心
张敬轩|Hins Cheung,Hins|张敬宣,张景轩,张境轩|酷爱,过云雨,断点,我的未来,留低,小丑
古巨基|Leo Ku,Leo|古巨鸡,顾巨基|爱到尽头,必杀技,情歌王,所有的光,每一个晚上,爱与诚
李克勤|Hacken Lee,Hacken,克勤|李克琴,李可勤|红日,月半小夜曲,护花使者,一生不可自决,回首,不如不见,卡拉永远OK
谭咏麟|Alan Tam,Alan,校长|谭咏林,谈咏麟,谭永麟|爱在深秋,水中花,朋友,讲不出再见,难舍难分,一生中最爱,暴风女神,爱的根源,幸福的人
许冠杰|Sam Hui,Sam|徐冠杰,许官杰|半斤八两,铁塔凌云,浪子心声,难忘你,鬼马双星,双星情歌,财神到,天才白痴梦
Beyond|Beyond,黄家驹,家驹|比扬,碧云,Beyond乐队|海阔天空,光辉岁月,真的爱你,喜欢你,不再犹豫,长城,灰色轨迹,大地,谁伴我闯荡,再见理想,农民,情人,早班火车,冷雨夜
李玟|CoCo Lee,CoCo,Coco|李民,李文,可可李|月亮代表我的心,Di Da Di,想你的时候,被爱,Before I Fall in Love,Promise Me,Hero
郑中基|Ronald Cheng,Ronald|郑中奇,正中基|无赖,爱不释手,俾你,放不低,哎呀
杨千嬅|Miriam Yeung,Miriam|杨千华,杨千桦,杨前华,羊千嬅|少女的祈祷,小城大事,处处吻,勇,可惜我是水瓶座,野孩子,再见二丁目,天梯,我的亲爱,女人的天空
陈慧琳|Kelly Chen,Kelly|陈惠琳,陈慧林|记事本,花花宇宙,爱情你好,每一个晚上,Candy,爱情加速度
杜德伟|Alex To,Alex|杜德威,杜得伟|Hey Girl,你的冷漠,狠狠爱,我要的只是你,Oh Baby,别问我是谁
侧田|Justin Lo,Justin|测田,侧天,册田|一事无成,命硬,很想很想,爱未央,咎由自取,Oh My God,不甘
卫兰|Janice Vidal,Janice|卫蓝,魏兰|最后一次,好好爱,没有爱,多余,几时
王菀之|Ivana Wong,Ivana|王婉之,王宛之,王苑之|一世,初恋,一次过
薛凯琪|Fiona Sit,Fiona|薛凯奇,薛楷琪|小宇宙,爱我的人,笑傲江湖,Hello,公主病
麦浚龙|Juno Mak,Juno|麦俊龙,麦军龙|三年二班,恍然间,Superb
陈小春|Jordan Chan,Jordan|陈小纯|算你狠,独家记忆,神啊救救我,没有你我怎么办,我是山东人,千杯不醉
郑伊健|Ekin Cheng,Ekin|郑一健,郑伊建|友情岁月
吴雨霏|Kary Ng,Kary|吴雨飞,吴宇霏,伍雨霏|爱情本色,又一年,爱你,最后的一首歌,孤独的人
邓紫棋|G.E.M.,GEM,Gloria Tang,G.E.M|邓子琪,等紫棋,邓子棋,邓紫琪,邓子其,蹬紫棋,杰姆,吉姆|泡沫,光年之外,倒数,画,来自天堂的魔鬼,喜欢你,多远都要在一起,再见,龙卷风,摩天大楼,A.I.N.Y.,单行道,句号,离开地球表面
周国贤|Edmond Leung,Edmond|周国先,周国弦|有些爱,鼓励,忘记你我做不到,夏天
方大同|Khalil Fong,Khalil|方大东,方大统,房大同|爱爱爱,三人游,红豆,Love Song,Sunday Bossa,春风吹,梦想家
许志安|Andy Hui|许志俺,徐志安|痛哭,爱的呼唤,最爱是你,Together
钟镇涛|Kenny Bee,Jonathan Cheung|钟振涛,钟阵涛|谁为我定做,谁说
叶倩文|Sally Yeh|叶千文,叶倩雯,野倩文|潇洒走一回,祝福,迟来的春天,零时十分,明天我要嫁给你
林子祥|George Lam,George|林子翔,林子详|分分钟需要你,男儿当自强,谁能明白我,敢爱敢做,每天爱你多一些,十分十分喜欢你
关淑怡|Shirley Kwan,Shirley|关淑仪,官淑怡|珍惜再见,有心人,信
莫文蔚|Karen Mok,Karen|莫文慰,莫温蔚|盛夏的果实,阴天,他不爱我,当你,慢慢喜欢你,忽然之间,这世界那么多人,如果没有你,电台情歌
梁咏琪|Gigi Leung,Gigi|梁永琪,梁勇琪|胆小鬼,迟来的爱,短发,你抱着我吧,新不了情
Twins|蔡卓妍,钟欣桐,Twins|推斯,忒温斯|下一站天后,风筝与风,恋爱大过天
草蜢|Grasshopper|草猛,草蒙|失恋阵线联盟,宝贝对不起,半点心,青春的赌注,爱我就吻我
MIRROR|Mirror|米乐|Warrior,不easy
姜涛|Keung To|姜道,江涛|
卢瀚霆|Anson Lo|卢汉庭,卢瀚庭|
吕爵安|Edan Lui|吕觉安|
李幸倪|Gin Lee|李幸尼,李辛倪|一步之遥
周慧敏|Vivian Chow|周惠敏,周会敏|最爱
陈百强|Danny Chan||一生何求,偏偏喜欢你,念亲恩,深爱着你,漫步人生路
徐小凤|Paula Tsui|徐晓凤,许小凤|顺流逆流,风雨同路,每一个晚上,彩云追月
罗文|Roman Tam||狮子山下,小李飞刀,家变,射雕英雄传,上海滩
温拿|Wynners||
苏永康|William So||爱一个人好难,男人最痛
黄凯芹|Alvin Wong|黄凯琴|
达明一派|Tat Ming Pair,达明|达明一牌|今夜星光灿烂,禁色的爱,石头记,天问,你还爱我吗
黄耀明|Anthony Wong|黄耀鸣|
林峯|Raymond Lam|林锋,林风|
邝美云|Cally Kwong||最爱,爱得太迟
彭羚|Cass Phang||
泳儿|Vincy Chan,Vincy|永儿,咏儿|
谢安琪|Kay Tse|谢安其,谢安奇|钟无艳,今天没有明天
张智霖|Julian Cheung|张志林,张智林|
陈晓东|Daniel Chan|陈小冬|
何韵诗|Denise Ho|何运诗,何韵时|
陈柏宇|Jason Chan|陈百宇,陈柏雨|
周柏豪|Pakho Chau|周伯豪,周百豪|
王杰|Dave Wang|王洁,王节|一场游戏一场梦,不再让你孤单,回家,忘了你忘了我,安妮
郑少秋|Adam Cheng|郑少丘|楚留香
汪明荃|Liza Wang|汪明全|万水千山总是情
甄妮|Jenny Tseng|真妮|明日话今天
区瑞强|Au Shui Keung||
陈卓贤|Ian Chan|陈卓先|
柳应廷|Lokman Yeung|柳应庭|
刘俊谦|Jer Lau|刘俊乾|
郑欣宜|Joyce Cheng|郑欣怡|
钟嘉欣|Linda Chung|钟佳欣|
黎瑞恩|Prudence Liew||
#tw
周杰伦|Jay Chou,Jay,周董,杰伦|周杰轮,周杰仑,周洁伦,周捷伦,周结伦,周杰论,周董事,Jay Chow|稻香,晴天,七里香,告白气球,青花瓷,夜曲,发如雪,以父之名,安静,简单爱,龙卷风,听妈妈的话,反方向的钟,彩虹,等你下课,不能说的秘密,烟花易冷,说好的幸福呢,双截棍,东风破,最长的电影,开不了口,蒲公英的约定,听见下雨的声音,明明就,说了再见,Mojito,黑色毛衣,园游会,枫,轨迹,星晴,爱在西元前,菊花台,倒带
蔡依林|Jolin Tsai,Jolin,Jolin Cai,蔡依琳|蔡一林,采依林,蔡衣林,乔琳|日不落,舞娘,倒带,说爱你,看我72变,Play我呸,爱无赦,马德里不思议,不一样又怎样,玫瑰少年,美人计,海盗,花蝴蝶,布拉格广场,大艺术家,Ugly Beauty
五月天|Mayday|五月田,伍月天|倔强,突然好想你,知足,温柔,拥抱,志明与春娇,恋爱ing,干杯,伤心的人别听慢歌,后来的我们,如烟,离开地球表面,我不愿让你一个人,盛夏光年,憨人,洋葱,终于结束的起点,派对动物,星空,笑忘书,诺亚方舟,步步
张惠妹|A-Mei,阿妹,Amei,A Mei|张慧妹,章惠妹,阿美|听海,我可以抱你吗,人质,三天三夜,记得,剪爱,真实,我要快乐,Bad Boy,谢谢你的爱,原来你什么都不要,听见,让我哭,姐妹,够爱,彼岸
王力宏|Leehom Wang,Leehom,力宏|王力红,王立宏|大城小爱,唯一,依然爱你,你不知道的事,心中的日月,Forever Love,花田错,落叶归根,不可能错过你,龙的传人,爱的就是你,公转自转,改变自己,盖世英雄,我们的歌
林宥嘉|Yoga Lin,Yoga|林有嘉,林右嘉,林友嘉|说谎,浪费,成全,心酸,天真有邪,想自由,你是我的眼,兜圈,全世界失眠
萧敬腾|Jam Hsiao,Jam|萧敬藤,肖敬腾,萧井腾|王妃,海芋恋,新不了情,决定不爱你,不想懂你
张韶涵|Angela Zhang,Angela Chang,Angela|张少涵,章韶涵|隐形的翅膀,欧若拉,梦里花,淋雨一直走,亲爱的你怎么不在身边,阿刁,遗失的美好,Dream
田馥甄|Hebe Tien,Hebe,Hebe Tian|田富贞,田馥贞,田福甄|小幸运,魔鬼中的天使,你就不要想起我,不醉不会,还是要幸福,寂寞寂寞就好,怎么办,我要你,渺小,日常
S.H.E|SHE,She,she,S H E|她们,舍|中国话,Super Star,不想长大,恋人未满,长发及腰,美丽新世界,候鸟,波斯猫,我爱你,热带雨林
罗志祥|Show Luo,Show|罗志翔,罗志像|爱转角,精舞门,罗志祥,Moving
周兴哲|Eric Chou,Eric|周兴者,周星哲,周兴折|以后别做朋友,你,怎么了,你好不好,如果雨之后,永不失联的爱
陈绮贞|Cheer Chen,Cheer|陈绮珍,陈琪贞|旅行的意义,小步舞曲,鱼,还是会寂寞,太阳
苏打绿|Sodagreen,Soda Green|苏打绿|小情歌,无与伦比的美丽,我好想你,你在烦恼什么,吉他手
杨丞琳|Rainie Yang,Rainie|杨成琳,杨承琳|暧昧,雨爱,理想情人,左边,Love Me
范玮琪|Fan Weiqi,Christine Fan,范玮奇|范伟琪,范炜琪|最初的梦想,一个像夏天一个像秋天,是非题,那些花儿,我们的纪念日
潘玮柏|Will Pan,Wilber Pan,Will|潘伟柏,潘玮伯|不得不爱,快乐崇拜,哎呦
吴青峰|Wu Qingfeng,青峰|吴清峰,吴青锋|起风了,太空人,Winter
伍佰|Wu Bai,伍佰 & China Blue|五百,伍百|突然的自我,浪人情歌,挪威的森林,Last Dance,爱你一万年,世界第一等,被动
罗大佑|Luo Dayou,Lo Ta-yu|罗大有,罗大右|童年,恋曲1990,鹿港小镇,光阴的故事,之乎者也,爱的箴言,亚细亚的孤儿,明天会更好
邓丽君|Teresa Teng,Teresa,邓丽君|邓丽军,邓丽均,登丽君|月亮代表我的心,甜蜜蜜,我只在乎你,小城故事,恰似你的温柔,偿还,漫步人生路,千言万语,又见炊烟,在水一方,但愿人长久
李宗盛|Jonathan Lee,宗盛|李宗胜,李总盛|山丘,凡人歌,爱的代价,鬼迷心窍,我是一只鱼,当爱已成往事,忙与盲,给自己的歌
刘若英|Rene Liu,Rene,奶茶|刘若鹰,刘若莹,刘约英|后来,成全,很爱很爱你,为爱痴狂,当爱继续,原来你也在这里,骄傲,一辈子的孤单
王心凌|Cyndi Wang,Cyndi|王心玲,王欣凌|爱你,第一次爱的人,睫毛弯弯,彩虹的微笑,当你,花的嫁纱
陶喆|David Tao,David|陶哲,桃喆,陶折|爱很简单,今天你要嫁给我,普通朋友,寂寞的季节,黑色柳丁,Melody
张震岳|A-Yue,Ayal Komod,阿岳|张震月,章震岳|再见,爱我别走,思念是一种病,小宇
张信哲|Jeff Chang,Jeff|张信喆,张信折,章信哲|爱如潮水,过火,白月光,信仰,别怕我伤心
周华健|Emil Chau,Emil,华健|周华建,周华剑|朋友,花心,风雨无阻,刀剑如梦,最爱,让我欢喜让我忧,难道,亲亲我的宝贝,忘忧草,有梦
齐秦|Chyi Chin|奇秦,齐琴|外面的世界,大约在冬季,狼,往事随风
费玉清|Fei Yu-ching,Fei Yuqing|费玉青,肥玉清|一剪梅,千里之外,梦驼铃,晚安曲
费翔|Chris Phillips|费祥|故乡的云,冬天里的一把火
童安格|Tong Ange|童安歌|其实你不懂我的心,明天你是否依然爱我
赵传|Chao Chuan|赵船|我是一只小小鸟,我终于失去了你
庾澄庆|Harlem Yu,Harlem|庾澄清,于澄庆,鱼澄庆|情非得已,让我一次爱个够,春光乍泄,最爱
动力火车|Power Station|动力火炬|当,忠孝东路走九遍
周传雄|Steve Chou,小刚|周传熊,周川雄|黄昏,寂寞沙洲冷,我的心太乱,我难过
任贤齐|Richie Jen,Richie,齐哥|任贤其,任先齐,仁贤齐|心太软,对面的女孩看过来,天涯,传奇,春天花会开,飞
李圣杰|Sam Lee,Sam Lee|李圣洁,李胜杰|痴心绝对,手放开
苏慧伦|Tarcy Su,Tarcy|苏慧轮,苏惠伦|
林志炫|Terry Lin,Terry|林志玄,林智炫|离人,单身情歌,蒙娜丽莎的眼泪,没离开过
辛晓琪|Winnie Hsin,Winnie|辛小琪,辛晓奇|味道,领悟,我比谁都清楚
陈淑桦|Sarah Chen,Sarah|陈淑华,陈叔桦|梦醒时分,笑红尘,问
万芳|Wan Fang,Wan Fang|万方|新不了情,伤痕
彭佳慧|Julia Peng,Julia|彭佳会,彭家慧|相见恨晚,走在红毯那一天
江蕙|Jody Chiang,Jody|江惠,江慧|家后,酒后的心声
蔡琴|Tsai Chin,Tsai Chin|蔡勤,蔡秦|恰似你的温柔,被遗忘的时光,你的眼神
郑智化|Zheng Zhihua,Tension|郑智华,郑志化|水手,星星点灯
许茹芸|Valen Hsu,Valen|许如芸,徐茹芸|如果云知道,独角戏,留言
杨培安|Yang Pei-an|杨培安|我的歌声里
徐佳莹|LaLa Hsu,Lala|徐佳盈,徐家莹|身骑白马,大眠
艾怡良|Eve Ai,Eve|艾怡凉|
卢广仲|Crowd Lu|卢广中,鹿广仲|鱼仔,几分之几
魏如萱|Waa Wei,Waa|魏如宣|
谢和弦|R-chord,R chord|谢和贤|
林志颖|Jimmy Lin,Jimmy|林志影,林志映|十七岁
飞轮海|Fahrenheit|飞轮嗨,飞伦海|
信乐团|Shin,信|信乐团|死了都要爱,离歌,海阔天空
告五人|Accusefive|告五人|披星戴月的想你,爱人错过
茄子蛋|EggPlantEgg|茄子蛋|浪流连
草东没有派对|No Party For Cao Dong|草东没有派对|大风吹,烂泥
玖壹壹|95line,Nine One One|久一一,九一一|
苏见信|Alex Su,Alex|苏见新,苏建信|
杨宗纬|Aaron Yang|杨宗伟,杨宗玮|洋葱,其实都没有
陈势安|Chen Shih-an,Aniu|陈世安|
梁文音|Liang Wenyin,Wen Yin|梁文英|
郭静|Claire Kuo,Claire|郭晶|
蔡旻佑|Evan Tsai,Evan|蔡旻右|
周蕙|Zhou Hui,Rita Chou|周惠|
范晓萱|Mavis Fan,Mavis|范小萱|
萧亚轩|Elva Hsiao,Elva|萧亚宣,肖亚轩|
林依晨|Ariel Lin|林依辰|
陈嘉桦|Ella Chen,Ella|陈嘉华|
陈昇|Bobby Chen|陈声,陈升|
张宇|Phil Chang,Phil|张雨|
谢金燕|Jinyan Hsieh|谢金雁|
黄小琥|Tiger Huang|黄小虎|
张清芳|Ricky Chang|张清方|
姜育恒|Jiang Yuheng|姜育衡|
丁当|Della Ding,Della|丁噹,丁党|
邰正宵|Tai Zhengxiao|台正宵|
张雨生|Tom Chang|张雨声,张语生|大海,我的未来不是梦,一天到晚游泳的鱼,口是心非,天天想你
黄品源|Huang Pin Yuan,品源|黄品远,黄品园|小薇,你怎么舍得我难过,海浪
A-Lin|黄丽玲,A林|艾琳,阿林|给我一个理由忘记,有一种悲伤,失恋无罪,好想爱这个世界啊,幸福了然后呢
阿桑|Asang|阿三,阿嗓|一直很安静,叶子,寂寞在唱歌
韦礼安|William Wei,William|韦礼按,魏礼安|还是会寂寞,如果可以,女孩
李佳薇|Jess Lee,Jess|李佳微,李嘉薇|煎熬,像天堂的悬崖
黄义达|Mr.Wang,Jason Huang|黄义大,黄意达|那女孩对我说,天后
张栋梁|Zhang Dong Liang|张东梁,张栋良|当你孤单你会想起谁
伍思凯||伍思恺,五思凯|特别的爱给特别的你
巫启贤|Wu Qi Xian|巫启先,吴启贤|太傻,好想好想,就让这爱慢慢飘
江美琪|Maggie Chiang|江美奇,江美琪|亲爱的你怎么不在我身边
萧煌奇|Xiao Huang Qi|萧黄奇,小煌奇|你是我的眼,新不了情
吴奇隆|Nicky Wu|吴其隆,吴奇龙|祝你一路顺风,太傻
凤飞飞|Feng Fei Fei|冯飞飞,凤非非|追梦人,月朦胧鸟朦胧,我是一片云
孟庭苇|Meng Ting Wei|孟廷苇,梦庭苇|风中有朵雨做的云,冬季到台北来看雨
游鸿明|You Hong Ming|游红明,尤鸿明|下沉
齐豫|Qi Yu|齐余,奇豫|橄榄树,欢颜
叶炫清|Ye Xuan Qing|叶炫青,叶宣清|离人
#my
梁静茹|Fish Leong,Fish,茹茹|梁静如,梁静儒,凉静茹,梁净茹|勇气,宁夏,崇拜,可惜不是你,分手快乐,会呼吸的痛,暖暖,爱久见人心,情歌,婚礼的祝福
戴佩妮|Penny Tai,Penny|戴佩尼,代佩妮,戴配妮|怎样,你要的爱,街角的祝福,没有你的日子
光良|Michael Wong,Michael|光亮,广良,王光良|童话,约定,第一次,右手边
品冠|Victor Wong,黄品冠|品官,品关,品馆|门没锁,无可救药,最想环游的世界
阿牛|A Niu,Ah Niu|阿妞,阿纽|
黄明志|Namewee,Wee Meng Chee|黄明治,黄名志,黄明智|
曹格|Gary Chaw,Gary|曹哥,曹革|背叛,寂寞先生
李心洁|Fiona Lee||
许美静|Valen Hsu||城市触摸
林俊杰|JJ Lin,JJ,JJ林|林俊洁,林俊捷,林俊结,林君杰,林俊接,JJ Lin,杰杰林|江南,曹操,修炼爱情,小酒窝,她说,不为谁而作的歌,可惜没如果,背对背拥抱,一千年以后,美人鱼,学不会,故事细腻,黑夜问白天,杀手,翅膀,爱不会绝迹,第几个100天,那些你很冒险的梦,醉赤壁,心墙,偏爱,裂缝中的阳光,将故事写成我们,不将就
孙燕姿|Stefanie Sun,Stefanie,燕姿|孙艳姿,孙燕子,孙雁姿,孙燕资|遇见,绿光,我怀念的,逆光,第一天,天黑黑,开始懂了,半句再见,神奇,我也很想他,眼泪成诗,风筝,雨天,懂事,尚好的青春,克卜勒,当冬夜渐暖,漂向北方
蔡健雅|Tanya Chua,Tanya|蔡建雅,菜健雅,蔡健亚|红色高跟鞋,无底洞,达尔文,双栖动物,说中了,Beautiful Love,Missing
阿杜|Ah Du,A-Do|阿肚,阿度,阿杜|他一定很爱你,坚持到底,天亮了,撕夜,Hello
陈洁仪|Kit Chan|陈洁丽|回家
梁文福|Liang Wenfu|梁文福|新加坡派
Siti Nurhaliza|西蒂,西提,西蒂努哈丽莎,西蒂诺哈丽莎,Dato Siti Nurhaliza,Dato' Sri Siti Nurhaliza|西提努哈丽莎,西蒂诺哈莉莎,斯蒂努哈丽莎,席蒂,西蒂娜哈利莎,Siti Nurhaliza|Cindai,Bukan Cinta Biasa,Percayalah,Purnama Merindu,Jerat Percintaan,Biarlah Rahsia,Kau Kekasihku,Aku Cinta Padamu,Sudah Tiba Masa
Yuna|Yuna Zarai,尤娜,Yuna|优娜,尤那,尤纳|Terukir Di Bintang,Crush,Rescue,Lullabies,Dan Sebenarnya,Deeper Conversation,Decorate
Ziana Zain|Ziana||Madah Berhelah,Berpisah Jua
Sheila Majid|Sheila|希拉马吉|Antara Anyer Dan Jakarta,Legenda,Warna,Sinaran
Jamal Abdillah|Jamal|扎马阿布迪拉|
Search|Search Band|西奇|Isabella,Fantasia Bulan Madu,Hati Emas,Cinta Buta,Pelita,Gerhana
Wings|Wings Band|翼|Hukum Karma,Sejati,Kopiah Putih,Yang Terindah,Belaian Jiwa,Hanya Kau
Exists|Exist|依思迪|Mentari Merah Di Ufuk Timur,Ukir Namamu
Iklim|Iklim Band||Suci Dalam Debu,Gadis Ku
XPDC|Xpdc||
Spring|Spring Band||
Slam|Slam Band||
Misha Omar|Misha||
Faizal Tahir|Faizal||Sampai Syurga
Hael Husaini|Hael||
Aina Abdul|Aina||
Najwa Mahiaddin|Najwa Latif,Najwa|纳吉瓦|
Shila Amzah|Shila||Patah Seribu
Mawi|Mawi||
Ajai|Ajai||
Hujan|Hujan Band||Pemuja Rahsia
Zee Avi|Zee Avi|泽阿维,Z Avi|Bitter Heart,No Christmas For Me,Honeydew
Joe Flizzow|Joe Flizzow||
Altimet|Altimet||
Dayang Nurfaizah|Dayang||
Fauziah Latiff|Fauziah||
Ning Baizura|Ning||
Jaclyn Victor|Jaclyn|杰克琳维克多|
Sudirman|Sudirman Haji Arshad||Balik Kampung,Tak Ingin Sendiri
P. Ramlee|P Ramlee,Tan Sri P. Ramlee||
Raihan|Raihan Band||Iman Mutiara,Demi Masa
Hijjaz|Hijjaz||
Ella|Ella Rock Queen||
M. Nasir|M Nasir,Dato' M. Nasir||
Hattan|Hattan||
Mas Idayu|Mas Idayu||
Atilia|Atilia||
Ernie Zakri|Ernie||
SonaOne|Sona One||
Bunkface|Bunkface||
Rossa|Rossa||Ayat-Ayat Cinta,Pudar,Tegar,Hati Yang Kau Sakiti
Judika|Judika||Aku Yang Tersakiti,Bukan Rayuan Gombal,Jadi Aku Sebentar Saja
Afgan|Afgan Syahreza|阿夫干|Sadis,Bukan Cinta Biasa,Terima Kasih Cinta
Raisa|Raisa Andriana|莱莎|Terjebak Nostalgia,Jatuh Hati,Kali Kedua,Could It Be
Tulus|Tulus|图卢斯|Monokrom,Pamit,Hati-Hati Di Jalan,Sepatu,Gajah
NOAH|Noah Band|诺亚乐队|Separuh Aku,Tak Lagi Sama,Mimpi Yang Sempurna,Yang Terdalam
Peterpan|Peterpan Band|彼得潘|Ada Apa Denganmu,Menghapus Jejakmu,Bintang Di Surga,Semua Tentang Kita,Khayalan Tingkat Tinggi,Taman Langit
Dewa 19|Dewa Nineteen,Dewa|德瓦|Kangen,Separuh Nafas,Pupus,Cinta Gila,Roman Picisan,Risalah Hati,Kirana
Ungu|Ungu Band|翁古|Cinta Dalam Hati,Andai Ku Tahu,Demi Waktu
Slank|Slank|斯兰克|Terlalu Manis,Kamu Harus Pulang,Ku Tak Bisa
Sheila On 7|Sheila On Seven|希拉安七|Dan,Sephia,Kita,Anugerah Terindah Yang Pernah Kumiliki,Pejantan Tangguh
Armada|Armada Band||Asal Kau Bahagia,Pergi Pagi Pulang Pagi
ST12|ST 12||Putri Iklan,Saat Terakhir
Kangen Band|Kangen||Tentang Bintang,Penantian Yang Tertunda
Wali|Wali Band||Cari Berkah,Bukan Bang Toyib
D'Masiv|Dmasiv,D Masiv||Cinta Ini Membunuhku,Diam Tanpa Kata,Jangan Menyerah,Merindukanmu
Gigi|Gigi Band||11 Januari,Janji,Nirwana
Padi|Padi Band||Sobat,Mahadewi,Semua Tak Sama,Begitu Indah,Kasih Tak Sampai
Naff|Naff Band||Akhirnya Ku Menemukanmu
Andra and The Backbone|Andra||Sempurna
Tompi|Tompi||Menghujam Jantungku
Agnez Mo|Agnes Monica,Agnes|艾格尼丝|Tak Ada Logika,Coke Bottle
Anji|Anji||Dia,Menunggu Kamu
Isyana Sarasvati|Isyana||Keep Being You,Tetap Dalam Jiwa,Kau Adalah
Maudy Ayunda|Maudy||Perahu Kertas
Ayu Ting Ting|Ayu Ting Ting||Alamat Palsu,Sambalado
Via Vallen|Via Vallen||Sayang,Meraih Bintang
Kerispatih||克里斯帕蒂|Mengenangmu,Tapi Bukan Aku,Lagu Rindu
Jikustik||积库斯蒂克|Puisi,Pandangan Pertama
Letto||莱托|Sandaran Hati,Permintaan Hati,Ruang Rindu
Nidji||尼吉|Hapus Aku,Laskar Pelangi,Biarlah
Andmesh|Andmesh Kamaleng||Cinta Luar Biasa,Hanya Rindu
Fiersa Besari|Fiersa||Celengan Rindu,Waktu yang Salah,April
Pamungkas||帕蒙卡斯|To the Bone,One Only,Walk the Talk
Mahalini||马哈丽妮|Sial,Kisah Sempurna
Rhoma Irama|Bang Haji||Begadang,Darah Muda,Terajana
Iwan Fals||伊万法尔斯|Bento,Sore Tugu Pancoran,Ibu,Oemar Bakri
Chrisye||克里斯耶|Kala Cinta Menggoda,Anak Jalanan,Hip Hip Hura
Naim Daniel||纳伊姆|Dirimu,Sudah Kuduga
Hael Husaini Official|Hael|海尔|Bayangan,Kekasih
Aiman Tino||艾曼提诺|Hati Yang Terpilih
Faizal Tahir Official||法伊扎尔|Huwa,Sampai Syurga
#cn
汪峰|Wang Feng|汪锋,王峰,汪风|北京北京,春天里,存在,怒放的生命,飞得更高,光明,河流,当我想你的时候
许嵩|Vae,Xu Song,Vae许嵩|许松,徐嵩,许崇|有何不可,断桥残雪,清明雨上,玫瑰花的葬礼,灰色头像,多余的解释,惊鸿一面,如果当时,坏孩子,庐州月
薛之谦|Joker Xue,Joker|薛志谦,薛之前,雪之谦,薛之签|演员,丑八怪,认真的雪,你还要我怎样,绅士,其实,方圆几里,初学者,刚刚好,动物世界,意外
周深|Zhou Shen,Charlie Zhou|周身,周生,周神|大鱼,小美满,光亮,化身孤岛的鲸,浪人琵琶,起风了
毛不易|Mao Buyi|毛布衣,毛不一,毛不异|消愁,像我这样的人,平凡的一天,一荤一素,牧马城市
张杰|Jason Zhang,Zhang Jie|张洁,章杰|逆战,着魔,这就是爱,他不懂,明天过后,我想
华晨宇|Hua Chenyu|华晨雨,花晨宇,华辰宇|烟火里的尘埃,好想爱这个世界啊,齐天,我管你
李荣浩|Li Ronghao,Ronghao|李荣昊,李荣好,李容浩|李白,模特,不将就,年少有为,麻雀,老街,爸爸妈妈,作曲家,戒不掉,贝贝
李健|Li Jian|李剑,李建|传奇,贝加尔湖畔,初恋,风吹麦浪
朴树|Pu Shu|仆树,朴数|平凡之路,白桦林,那些花儿,生如夏花
陈粒|Chen Li,Chen Li|陈丽,陈力|走马,小半,易燃易爆炸
赵雷|Zhao Lei|赵磊,赵雷|成都,画,少年锦时,南方姑娘
宋冬野|Song Dongye|宋东野,宋冬夜|董小姐,安和桥,斑马斑马
马頔|Ma Di|马笛,马迪|南山南
逃跑计划|Escape Plan|逃跑计画|夜空中最亮的星
痛仰|Miserable Faith|痛痒,通仰|公路之歌
新裤子|New Pants|新库子|你要跳舞吗
许巍|Xu Wei|徐伟,许伟|蓝莲花,曾经的你,完美生活,旅行
郑钧|Zheng Jun|郑军|回到拉萨
崔健|Cui Jian|崔建,崔剑|一无所有
那英|Na Ying|那鹰,哪英|征服,默,白天不懂夜的黑
韩红|Han Hong|韩宏,韩虹|天路
刀郎|Dao Lang|刀狼,道郎|2002年的第一场雪,披着羊皮的狼,罗刹海市,西海情歌
凤凰传奇|Phoenix Legend|凤凰传说,凤凰转奇|月亮之上,最炫民族风,自由自在
筷子兄弟|Chopstick Brothers|快子兄弟|小苹果,老男孩
庞龙|Pang Long|庞隆|两只蝴蝶
杨坤|Yang Kun|杨昆|无所谓
汪苏泷|Silence Wang,Wang Sulong|汪苏龙,王苏泷|有点甜,不分手的恋爱,耿耿于怀
徐良|Xu Liang|徐亮|坏女孩
胡彦斌|Hu Yanbin|胡彦彬,胡燕斌|红颜
陈楚生|Chen Chusheng|陈楚升|有没有人告诉你
李宇春|Chris Lee,Li Yuchun|李雨春,李宇纯|下个路口见
周笔畅|Bibi Zhou|周必畅,周笔唱|笔记
张靓颖|Jane Zhang|张靓影,张亮颖,张静颖|画心
张碧晨|Zhang Bichen|张碧辰,张碧臣|凉凉,年轮
孙楠|Sun Nan|孙男|你快回来
腾格尔|Tengger|腾格尔,腾哥尔|天堂
刘欢|Liu Huan|刘环,刘换|好汉歌,从头再来,弯弯的月亮
韦唯|Wei Wei|韦为|爱的奉献
宋祖英|Song Zuying|宋祖莹|辣妹子
杨钰莹|Yang Yuying|杨玉莹|轻轻的告诉你
毛宁|Mao Ning|毛宁|涛声依旧
屠洪刚|Tu Honggang|屠红刚|霸王别姬
小虎队|Little Tigers|小虎对|爱,青苹果乐园
蔡徐坤|Cai Xukun,KUN|蔡旭坤,蔡徐昆|
王俊凯|Karry Wang,Karry|王俊恺,王君凯|
易烊千玺|Jackson Yee,Jackson Yi|易阳千玺,易烊千喜|
王源|Roy Wang,Roy|王圆,王元|
鹿晗|Lu Han|鹿汉,路晗|
张艺兴|Lay Zhang,Lay|张艺星,张义兴|
肖战|Xiao Zhan|萧战,肖站|
王一博|Wang Yibo|王一波,王亿博|
陈雪凝|Chen Xuening|陈雪宁|绿色
海来阿木|Hailai Amu|海来阿牧|点歌的人
隔壁老樊|Gebi Laofan|隔壁老范|我曾
房东的猫|Landlord's Cat|房东的毛|云烟成雨
水木年华|Shui Mu Nian Hua|水木年华|在他乡
羽泉|Yu Quan|雨泉|奔跑
黑豹|Black Panther|黑豹乐队|无地自容
唐朝|Tang Dynasty|唐朝乐队|梦回唐朝
降央卓玛|Jiangyang Zhuoma|降央卓马|西海情歌
李玉刚|Li Yugang|李玉钢|刚好遇见你
郭顶|Guo Ding|郭鼎|水星记
胡夏|Hu Xia|胡下|那些年
戴荃|Dai Quan|戴全|悟空
任然|Ren Ran|任燃|飞鸟和蝉
小潘潘|Xiao Panpan|小潘盼|学猫叫
宝石Gem|Gem|宝石|野狼disco
一支榴莲|Yi Zhi Liulian|一只榴莲|海底
展展与罗罗|Zhanzhan Luoluo|展展和罗罗|沙漠骆驼
菲道尔|Feidaoer|菲道尔|阿拉斯加海湾
单依纯|Shan Yichun|单依淳|
刘宇宁|Liu Yuning|刘雨宁|
王嘉尔|Jackson Wang|王佳尔,王加尔|
魏新雨|Wei Xinyu|魏欣雨|
鞠婧祎|Ju Jingyi|鞠静怡|
沈以诚|Shen Yicheng|沈以成|
庄心妍|Zhuang Xinyan|庄欣妍|
乌兰图雅|Wulan Tuya|乌兰图娅|套马杆
阿宝|A Bao|阿保|
朱之文|Zhu Zhiwen|朱之闻|大哥你好吗
蒋大为|Jiang Dawei|蒋大伟|
李谷一|Li Guyi|李古一|
毛阿敏|Mao Amin|毛阿民|思念
田震|Tian Zhen|田镇|执着
叶蓓|Ye Bei|叶贝|
零点|Zero Point|零点乐队|
轮回|Samsara Band|轮回乐队|
超载|Overload|超载乐队|
二手玫瑰|Second Hand Rose|二手玫瑰|
万能青年旅店|Omnipotent Youth Society|万能青年旅店|
谢天笑|Xie Tianxiao|谢天晓|
窦唯|Dou Wei|窦维|
花儿乐队|Flowers|花儿|
好妹妹乐队|Good Sister|好妹妹|
五条人|Wutiao Ren|五条人|
阿兰|Alan Dawa Dolma,阿兰达娃卓玛|阿兰|
乌兰托娅|Ulantuya|乌兰托雅|
云朵|Yun Duo|云多|
王二妹|Wang Ermei|王二妹|
郁可唯|Yisa Yu,Yisa|郁可维,于可唯|时间煮雨,路过人间,最幸福的事
金志文|Jin Zhi Wen|金志闻,金之文|远走高飞,为你而来
曲婉婷|Wanting Qu,Wanting|曲万婷,屈婉婷|我的歌声里,Drenched,在夏天
谭维维|Tan Weiwei|谭为为,谭维为|乌兰巴托的夜,给你一点颜色,如果有来生
王铮亮|Wang Zheng Liang|王争亮,王正亮|时光,我的好兄弟
祖海|Zu Hai|祖孩|好运来
黄龄|Huang Ling|黄灵,黄零|痒,高原红
梁博|Liang Bo|梁波,良博|出现又离开,男孩
郑源|Zheng Yuan|郑园,郑远|一万个舍不得,不要对我说
大籽|Da Zi|大子,大仔|白月光与朱砂痣
花粥|Hua Zhou|花周,花州|盗将行,出山
王靖雯|Wang Jing Wen|王静雯,王精雯|不爱我就拉倒
刘瑞琦|Liu Rui Qi|刘瑞奇,刘锐琦|房间,起风了
买辣椒也用券|Mai La Jiao Ye Yong Quan|买辣椒也用劵|起风了
张远|Zhang Yuan|张园,张元|嘉宾,我是不是你最疼爱的人
韩磊|Han Lei|韩雷,韩垒|向天再借五百年,走四方
姚贝娜|Yao Beina|姚贝纳,姚北娜|红颜劫,Let it go,心火
陈鸿宇|Chen Hong Yu|陈红宇,陈洪宇|理想三旬
沙宝亮|Sha Bao Liang|沙宝良,沙保亮|暗香,听说爱情回来过
弦子|Xian Zi|弦字,贤子|不得不爱
郭峰|Guo Feng|郭风,郭锋|心会跟爱一起走,让泪化作相思雨
陈瑞|Chen Rui|陈锐,陈睿|白狐
杨臣刚|Yang Chen Gang|杨成刚,杨臣钢|老鼠爱大米
香香|Xiang Xiang|相相|猪之歌
王麟|Wang Lin|王林,王邻|不谓侠
银临|Yin Lin|银林,银琳|牵丝戏,锦鲤抄
音阙诗听|Yin Que Shi Ting|音缺诗听|红昭愿
艾辰|Ai Chen|艾晨,爱辰|错位时空
大壮|Da Zhuang|大状,大庄|我们不一样,可不可以
王贰浪|Wang Er Lang|王二浪,王二郎|像鱼
高进|Gao Jin|高晋,高近|我的快乐就是想你
#en
Taylor Swift|Taylor|泰勒斯威夫特,泰勒·斯威夫特,太乐丝,泰勒丝,泰乐丝,霉霉,泰勒斯威夫,泰勒|Love Story,Shake It Off,Blank Space,Bad Blood,You Belong With Me,Anti-Hero,Cruel Summer,Lover,Style,Willow,Cardigan,All Too Well,Fortnight,Look What You Made Me Do
Ed Sheeran||艾德希兰,艾德·希兰,艾德谢兰,爱德希兰,艾德西兰,黄老板|Shape of You,Perfect,Thinking Out Loud,Photograph,Castle on the Hill,Bad Habits,Shivers,Happier,Galway Girl,I Don't Care,Sing,Lego House
Justin Bieber|Bieber,JB|贾斯汀比伯,贾斯汀·比伯,贾斯丁比伯,小贾,比伯|Baby,Sorry,Love Yourself,What Do You Mean,Peaches,Ghost,Stay,Yummy,One Time,Boyfriend,Intentions
Bruno Mars|Bruno|布鲁诺马尔斯,布鲁诺·马尔斯,布鲁诺火星,火星哥,火星人布鲁诺|Just The Way You Are,Uptown Funk,Locked Out of Heaven,When I Was Your Man,Grenade,Count On Me,That's What I Like,24K Magic,Treasure,The Lazy Song,Die With A Smile
Adele|Adele|阿黛尔,阿黛儿,阿德勒,阿呆|Someone Like You,Hello,Rolling in the Deep,Set Fire to the Rain,Easy On Me,Skyfall,When We Were Young,Send My Love,Chasing Pavements
Billie Eilish|Billie|比莉艾利什,比莉·艾利什,比利艾利什,碧梨,比莉|Bad Guy,Ocean Eyes,Lovely,When The Party's Over,Happier Than Ever,What Was I Made For,Bury a Friend,Birds of a Feather,Everything I Wanted
Ariana Grande|Ariana|爱莉安娜格兰德,爱莉安娜·格兰德,爱莉安娜,小爱,爱莉安娜格兰|Thank U Next,7 Rings,Side to Side,Problem,Into You,No Tears Left to Cry,God Is a Woman,Positions,Break Free,Dangerous Woman,Bang Bang
The Weeknd|Weeknd,Abel|威肯,周末人,盆栽,威克|Blinding Lights,Starboy,Save Your Tears,Can't Feel My Face,The Hills,Call Out My Name,I Feel It Coming,Die For You,Earned It
Dua Lipa|Dua|杜娃利帕,杜娃·利帕,杜阿利帕,露娜|Levitating,New Rules,Don't Start Now,One Kiss,Physical,IDGAF,Houdini,Training Season,Break My Heart
Coldplay|Coldplay|酷玩乐队,酷玩,冷播,冷玩|Yellow,Fix You,The Scientist,Viva La Vida,Paradise,Clocks,A Sky Full of Stars,Something Just Like This,Hymn for the Weekend,Magic,Higher Power
Maroon 5|Maroon Five,Maroon|魔力红,魔力红乐队,马龙五|Sugar,Moves Like Jagger,She Will Be Loved,Payphone,This Love,Memories,Girls Like You,Animals,One More Night,Maps,Don't Wanna Know
Imagine Dragons|Imagine Dragon|梦龙,梦龙乐队,想象巨龙,想象龙|Believer,Thunder,Radioactive,Demons,Whatever It Takes,Bad Liar,Enemy,Natural,It's Time,On Top of the World
Linkin Park|Linkin Park|林肯公园,林肯公园乐队|In the End,Numb,Faint,Crawling,What I've Done,Somewhere I Belong,New Divide,Breaking the Habit,Heavy,One More Light
Green Day|Green Day|绿日乐队,绿日,格林迪|Boulevard of Broken Dreams,Basket Case,Good Riddance,Wake Me Up When September Ends,American Idiot,Holiday,21 Guns
Avril Lavigne|Avril|艾薇儿,艾薇儿拉维尼,艾薇尔,艾维儿|Complicated,Sk8er Boi,Girlfriend,My Happy Ending,Wish You Were Here,Let Go,I'm With You,Smile,Head Above Water,When You're Gone
Katy Perry|Katy|凯蒂佩里,凯蒂·佩里,水果姐,凯蒂派瑞|Roar,Firework,Dark Horse,Teenage Dream,California Gurls,Hot N Cold,Last Friday Night,I Kissed a Girl,Wide Awake,Chained to the Rhythm
Rihanna|Rihanna|蕾哈娜,蕾哈娜,里安娜,RiRi|Umbrella,Diamonds,We Found Love,Work,Only Girl,S&M,Stay,Love on the Brain,Rude Boy,Needed Me
Beyonce|Beyoncé|碧昂丝,碧昂斯,小野猫|Halo,Single Ladies,Crazy in Love,Irreplaceable,Love On Top,Formation,If I Were a Boy,Drunk in Love,Cuff It
Lady Gaga|Gaga|嘎嘎小姐,女神卡卡,Lady嘎嘎,卡卡|Bad Romance,Poker Face,Shallow,Just Dance,Born This Way,Paparazzi,Alejandro,Million Reasons,Telephone,Rain on Me,Die With A Smile
Shawn Mendes|Shawn|肖恩门德斯,肖恩·门德斯,尚恩曼德斯,西恩曼德斯|Stitches,Treat You Better,There's Nothing Holdin' Me Back,Señorita,In My Blood,Mercy,Wonder,If I Can't Have You,Lost in Japan,Life of the Party
Charlie Puth|Charlie|查理普斯,查理·普斯,查理普特,查理扑斯|Attention,We Don't Talk Anymore,See You Again,One Call Away,How Long,Marvin Gaye,Light Switch,Dangerously,Left and Right
Sam Smith|Sam Smith|山姆史密斯,山姆·史密斯,萨姆史密斯|Stay With Me,Too Good at Goodbyes,I'm Not the Only One,Lay Me Down,Unholy,Writing's on the Wall,Dancing With a Stranger,Latch
One Direction|1D|单向乐队,一世代,单向组合,单向|What Makes You Beautiful,Story of My Life,Drag Me Down,Best Song Ever,Night Changes,Little Things,Steal My Girl,Live While We're Young,Perfect
Harry Styles|Harry|哈利斯泰尔斯,哈里斯泰尔斯,哈里·斯泰尔斯,哈利斯塔|As It Was,Watermelon Sugar,Adore You,Sign of the Times,Late Night Talking,Golden,Falling,Kiwi,Satellite
Post Malone|Post Malone|波斯特马龙,后马龙,邮差马龙|Circles,Sunflower,Rockstar,Congratulations,Better Now,White Iverson,I Fall Apart,Wow,Goodbyes,Psycho,Chemical
Drake|Drake|德雷克,德瑞克,德雷|God's Plan,Hotline Bling,One Dance,In My Feelings,Started From the Bottom,Passionfruit,Nice for What,Toosie Slide,Hold On We're Going Home
Eminem|Eminem|阿姆,艾米纳姆,埃米纳姆,姆爷|Lose Yourself,Without Me,The Real Slim Shady,Love the Way You Lie,Stan,Not Afraid,Mockingbird,Rap God,Sing for the Moment,My Name Is
Kanye West|Kanye|坎耶韦斯特,侃爷,肯耶|Stronger,Gold Digger,Heartless,Love Lockdown,Power,Jesus Walks,Runaway,All of the Lights,Flashing Lights
Olivia Rodrigo|Olivia|奥利维亚罗德里戈,奥莉维亚罗德里戈,奥利维亚|Drivers License,Good 4 U,Deja Vu,Vampire,Traitor,Brutal,Happier,Bad Idea Right,Get Him Back
Sia|Sia|希雅,西雅,Sia Furler|Chandelier,Cheap Thrills,Elastic Heart,The Greatest,Unstoppable,Titanium,Alive,Big Girls Cry,Never Give Up
Selena Gomez|Selena|赛琳娜戈麦斯,赛琳娜·戈麦斯,赛琳娜,塞莱娜|Lose You to Love Me,Come & Get It,Hands to Myself,Same Old Love,Good for You,Back to You,Wolves,Rare,Kill Em with Kindness,Love You Like a Love Song
Miley Cyrus|Miley|麦莉赛勒斯,麦莉·赛勒斯,麦莉塞勒斯,麦莉|Flowers,Wrecking Ball,Party in the U.S.A.,We Can't Stop,The Climb,Malibu,Midnight Sky,Adore You,7 Things,Nothing Breaks Like a Heart
Britney Spears|Britney|布兰妮,布兰妮斯皮尔斯,小甜甜,布兰尼|Baby One More Time,Toxic,Oops I Did It Again,Womanizer,Circus,Gimme More,Lucky,Everytime,Stronger,Piece of Me
Backstreet Boys|BSB|后街男孩,后街,后街男孩乐队|I Want It That Way,Everybody,As Long as You Love Me,Larger Than Life,Shape of My Heart,Quit Playing Games,Show Me the Meaning of Being Lonely,Incomplete,Drowning
Westlife|Westlife|西城男孩,西城男孩乐队,西城|My Love,Flying Without Wings,You Raise Me Up,Seasons in the Sun,Uptown Girl,Swear It Again,If I Let You Go,Fool Again,Unbreakable,World of Our Own,I Lay My Love on You,Mandy
Boyzone|Boyzone|男孩地带,男孩地带乐队|No Matter What,Words,Love Me for a Reason,A Different Beat,Picture of You,Baby Can I Hold You,All That I Need
NSYNC|N Sync,*NSYNC|超级男孩,新好男孩,恩辛克|Bye Bye Bye,It's Gonna Be Me,Tearin' Up My Heart,This I Promise You,I Want You Back,God Must Have Spent a Little More Time on You
Spice Girls|Spice Girls|辣妹组合,辣妹|Wannabe,Spice Up Your Life,Stop,2 Become 1,Say You'll Be There,Viva Forever,Goodbye
Celine Dion|Celine,Céline Dion|席琳迪翁,席琳·迪翁,席琳狄翁,席琳|My Heart Will Go On,The Power of Love,Because You Loved Me,All By Myself,It's All Coming Back to Me Now,I'm Alive,That's the Way It Is,Immortality,Think Twice
Whitney Houston|Whitney|惠特妮休斯顿,惠特尼休斯顿,惠妮休斯顿,惠妮|I Will Always Love You,I Wanna Dance with Somebody,Greatest Love of All,Saving All My Love for You,How Will I Know,One Moment in Time,I Have Nothing,Run to You
Mariah Carey|Mariah|玛丽亚凯莉,玛丽亚·凯莉,玛利亚凯莉,玛丽亚凯利|All I Want for Christmas Is You,Hero,Fantasy,We Belong Together,Without You,Always Be My Baby,Emotions,Vision of Love,One Sweet Day,Touch My Body
Michael Jackson|MJ|迈克尔杰克逊,迈克尔·杰克逊,迈克杰克逊,麦克杰克逊,杰克逊|Billie Jean,Thriller,Beat It,Smooth Criminal,Bad,Heal the World,Black or White,You Are Not Alone,Earth Song,Man in the Mirror,Don't Stop 'Til You Get Enough,They Don't Care About Us
Madonna|Madonna|麦当娜,玛丹娜,麦当那|Like a Virgin,Vogue,La Isla Bonita,Material Girl,Hung Up,Like a Prayer,Frozen,Papa Don't Preach,Holiday,Ray of Light
Queen|Queen Band|皇后乐队,皇后,女王乐队|Bohemian Rhapsody,We Will Rock You,We Are the Champions,Don't Stop Me Now,Somebody to Love,Another One Bites the Dust,Under Pressure,Killer Queen,I Want to Break Free,Radio Ga Ga,Love of My Life
The Beatles|Beatles|披头士,披头四,甲壳虫乐队,披头士乐队|Hey Jude,Let It Be,Yesterday,Come Together,Here Comes the Sun,Help,Something,Yellow Submarine,All You Need Is Love,Hello Goodbye,Michelle,Penny Lane
Eagles|The Eagles|老鹰乐队,老鹰,鹰乐队|Hotel California,Take It Easy,Desperado,Lyin' Eyes,One of These Nights,Take It to the Limit,Tequila Sunrise,Life in the Fast Lane
Bon Jovi|Bon Jovi|邦乔维,邦·乔维,邦乔飞|Livin' on a Prayer,It's My Life,Always,Bad Medicine,You Give Love a Bad Name,Wanted Dead or Alive,Bed of Roses,Have a Nice Day,Because We Can
Guns N' Roses|Guns N Roses,GNR|枪与玫瑰,枪花,枪花乐队|Sweet Child O' Mine,November Rain,Welcome to the Jungle,Don't Cry,Paradise City,Patience,Knockin' on Heaven's Door,Civil War
Nirvana|Nirvana|涅槃乐队,涅槃,尼尔瓦纳|Smells Like Teen Spirit,Come as You Are,Lithium,Heart-Shaped Box,In Bloom,All Apologies,About a Girl
Oasis|Oasis|绿洲乐队,绿洲,奥西斯|Wonderwall,Don't Look Back in Anger,Champagne Supernova,Live Forever,Supersonic,Stand by Me,Whatever,Some Might Say
Radiohead|Radiohead|电台司令,电台司令乐队,雷迪欧黑德|Creep,Karma Police,No Surprises,Fake Plastic Trees,High and Dry,Paranoid Android,Everything in Its Right Place
Michael Learns To Rock|MLTR,Michael Learns to Rock|迈克学摇滚,迈克尔学摇滚,迈克学摇摆,摇滚迈克,迈克学摇滚乐队|That's Why (You Go Away),Someday,25 Minutes,Sleeping Child,Paint My Love,Take Me to Your Heart,The Actor,Complicated Heart,Breaking My Heart,Love Will Never Lie,Out of the Blue,The Ghost of You
Air Supply|Air Supply|空中补给,空中补给乐队,空中供应|All Out of Love,Making Love Out of Nothing at All,Lost in Love,Even the Nights Are Better,Here I Am,Every Woman in the World,Two Less Lonely People in the World,The One That You Love
Bee Gees|Bee Gees|比吉斯,比吉斯乐队,比吉斯兄弟|Stayin' Alive,How Deep Is Your Love,Words,Massachusetts,Night Fever,More Than a Woman,Too Much Heaven,I Started a Joke
ABBA|Abba|阿巴,阿巴乐队,阿巴合唱团|Dancing Queen,Mamma Mia,Fernando,Waterloo,Super Trouper,Money Money Money,Take a Chance on Me,Thank You for the Music,Chiquitita,The Winner Takes It All
Carpenters|The Carpenters|卡朋特,卡朋特兄妹,木匠兄妹|Yesterday Once More,Close to You,Top of the World,Rainy Days and Mondays,We've Only Just Begun,Superstar,Please Mr. Postman,Sing,Only Yesterday
Bryan Adams|Bryan|布莱恩亚当斯,布莱恩·亚当斯,布赖恩亚当斯|Summer of '69,Everything I Do I Do It for You,Heaven,Please Forgive Me,Run to You,Cuts Like a Knife,Have You Ever Really Loved a Woman,All for Love,Straight from the Heart
Phil Collins|Phil Collins|菲尔柯林斯,菲尔·柯林斯,菲尔科林斯|In the Air Tonight,Against All Odds,You'll Be in My Heart,Another Day in Paradise,Easy Lover,Sussudio,One More Night,Two Hearts,Take Me Home
Elton John|Elton|艾尔顿约翰,埃尔顿约翰,艾尔顿·约翰,艾顿约翰|Your Song,Rocket Man,Tiny Dancer,Candle in the Wind,I'm Still Standing,Can You Feel the Love Tonight,Sacrifice,Don't Go Breaking My Heart,Sad Songs
Rod Stewart|Rod Stewart|罗德斯图尔特,罗德·斯图尔特,洛史都华|Maggie May,Sailing,Da Ya Think I'm Sexy,Have I Told You Lately,Forever Young,Tonight's the Night,The First Cut Is the Deepest
Eric Clapton|Clapton|埃里克克莱普顿,艾瑞克克莱普顿,克莱普顿|Tears in Heaven,Wonderful Tonight,Layla,Change the World,Cocaine,Bell Bottom Blues,Lay Down Sally
Chris Brown|Chris Brown|克里斯布朗,克里斯·布朗,克里斯布郎,小布朗|With You,Forever,No Guidance,Run It,Kiss Kiss,Look at Me Now,Loyal,Yeah 3x,Don't Wake Me Up
Usher|Usher|亚瑟小子,亚瑟,阿瑟|Yeah,Burn,U Remind Me,Confessions Part II,OMG,DJ Got Us Fallin' in Love,U Got It Bad,My Boo,Love in This Club
Alicia Keys|Alicia|艾丽西亚凯斯,艾丽西亚·凯斯,爱丽西亚凯斯|Fallin',No One,If I Ain't Got You,Girl on Fire,Empire State of Mind,Unbreakable,Underdog,You Don't Know My Name
Jason Mraz|Jason Mraz|杰森玛耶兹,杰森·玛耶兹,杰森玛拉兹,杰森马耶兹|I'm Yours,Lucky,I Won't Give Up,The Remedy,93 Million Miles,Have It All,Make It Mine,Love Is Still the Answer
John Mayer|John Mayer|约翰梅尔,约翰·梅尔,约翰迈尔|Gravity,Your Body Is a Wonderland,Slow Dancing in a Burning Room,Daughters,Waiting on the World to Change,Say,Free Fallin',Vultures,New Light
Passenger|Passenger|旅人,旅客,帕森格|Let Her Go,Holes,Scare Away the Dark,Anywhere,Hearts on Fire,Riding to New York,Heart's on Fire,Life's for the Living
Lewis Capaldi|Lewis Capaldi|刘易斯卡帕尔迪,路易斯卡帕尔迪,路易斯卡尔迪|Someone You Loved,Before You Go,Hold Me While You Wait,Forget Me,Bruises,Wish You The Best,Pointless
The Chainsmokers|Chainsmokers|烟鬼组合,烟鬼,老烟枪|Closer,Don't Let Me Down,Something Just Like This,Paris,Roses,Sick Boy,Takeaway,All We Know
Calvin Harris|Calvin Harris|卡尔文哈里斯,凯文哈里斯,凯尔文哈里斯,卡尔文·哈里斯|This Is What You Came For,We Found Love,Summer,Feel So Close,One Kiss,How Deep Is Your Love,Slide,Outside,Giant
Avicii|Avicii|艾维奇,阿维奇,艾维齐,艾维西|Wake Me Up,Hey Brother,Levels,The Nights,Waiting for Love,Without You,Addicted to You,Lonely Together,SOS
Martin Garrix|Garrix|马丁加里克斯,马丁·盖瑞斯,马丁盖瑞克斯|Animals,In the Name of Love,Scared to Be Lonely,Ocean,High on Life,There for You,Don't Look Down,Dreamer
Alan Walker|Alan Walker|艾伦沃克,艾伦·沃克,阿兰沃克,阿伦沃克|Faded,Alone,Sing Me to Sleep,On My Way,Darkside,The Spectre,Different World,Lily,Lost Control,Play
Marshmello|Marshmello|棉花糖,棉花糖DJ,马什梅洛|Happier,Alone,Friends,Silence,Wolves,Find Me,Moving On,Check This Out,Power
Zedd|Zedd|泽德,泽德DJ,仄德|Clarity,Stay,The Middle,Break Free,Spectrum,Beautiful Now,I Want You to Know,Find You
David Guetta|David Guetta|大卫库塔,大卫盖塔,大卫·库塔,大卫格塔|Titanium,When Love Takes Over,Without You,Memories,Play Hard,Sexy Bitch,Hey Mama,Shot Me Down,Bad
Kygo|Kygo|凯戈,奇戈,凯高|Firestone,Stole the Show,It Ain't Me,Higher Love,Stargazing,Born to Be Yours,Happy Now
Lauv|Lauv|劳夫,劳弗,老虎|I Like Me Better,Paris in the Rain,Modern Loneliness,Sims,Mean It,Feelings,There's No Way,Fuck I'm Lonely
Troye Sivan|Troye|特洛伊希文,特洛伊·希文,特洛伊西文|Youth,My My My,Strawberries & Cigarettes,Bloom,Rush,Talk Me Down,Angel Baby,One of Your Girls
Halsey|Halsey|霍尔西,哈尔西,荷西|Without Me,Closer,Bad at Love,Colors,Eastside,Graveyard,Control,Nightmare,Gasoline
Camila Cabello|Camila|卡米拉卡贝洛,卡米拉·卡贝洛,卡蜜拉|Havana,Señorita,Never Be the Same,Don't Go Yet,Bam Bam,Crying in the Club,Liar,Living Proof,My Oh My
Demi Lovato|Demi|黛米洛瓦托,黛米·洛瓦托,戴米洛瓦托,戴蜜|Sorry Not Sorry,Heart Attack,Skyscraper,Confident,Cool for the Summer,Give Your Heart a Break,Stone Cold,Let It Go,Tell Me You Love Me
Jonas Brothers|Jonas Brothers|乔纳斯兄弟,乔纳斯,强纳森兄弟|Sucker,Burnin' Up,Only Human,What a Man Gotta Do,Lovebug,SOS,Year 3000,Cool,Waffle House
Alessia Cara|Alessia|艾丽莎卡拉,阿莱西亚卡拉,艾莉西亚卡拉|Here,Scars to Your Beautiful,Stay,Growing Pains,Wild Things,Trust My Lonely,Out of Love
Lizzo|Lizzo|利佐,莉索,丽索|Good as Hell,Truth Hurts,About Damn Time,Juice,Rumors,Tempo,Boys,Cuz I Love You
Doja Cat|Doja Cat|多雅猫,杜嘉猫,朵佳猫|Say So,Kiss Me More,Need to Know,Woman,Paint the Town Red,Streets,Boss Bitch,Juicy,Like That
SZA|SZA|希扎,西扎,SZA|Kill Bill,Good Days,Snooze,Love Galore,The Weekend,Broken Clocks,Saturn,Shirt,Kiss Me More
Luis Fonsi|Fonsi|路易斯方西,路易斯·方西,路易方西|Despacito,Échame la Culpa,Imposible,Date la Vuelta,No Me Doy por Vencido,Aqui Estoy Yo
Shakira|Shakira|夏奇拉,夏奇拉,莎奇拉|Hips Don't Lie,Waka Waka,Whenever Wherever,Can't Remember to Forget You,She Wolf,La Tortura,Chantaje,Objection,Loca
Enrique Iglesias|Enrique|恩里克伊格莱西亚斯,恩里克,安立奎|Hero,Bailando,Escape,Be with You,Tonight,Do You Know,Takin' Back My Love,I Like It,Rhythm Divine
Ricky Martin|Ricky Martin|瑞奇马丁,里奇马丁,瑞奇·马丁|Livin' la Vida Loca,She Bangs,Maria,Shake Your Bon-Bon,La Mordidita,Vente Pa' Ca
Jennifer Lopez|J.Lo,JLo|詹妮弗洛佩兹,珍妮佛洛佩兹,洛佩兹,贾奈弗洛佩兹|Jenny from the Block,On the Floor,Waiting for Tonight,If You Had My Love,Love Don't Cost a Thing,Ain't It Funny,Let's Get Loud,Dance Again
Pitbull|Pitbull|比特犬,皮特布尔,斗牛犬|Timber,Give Me Everything,International Love,Feel This Moment,Fireball,Hotel Room Service,I Know You Want Me,Don't Stop the Party
BTS|Bangtan Boys,Bangtan|防弹少年团,防弹,BTS防弹|Dynamite,Butter,Boy With Luv,Fake Love,DNA,Spring Day,Permission to Dance,Blood Sweat & Tears,Life Goes On,Idol,Mic Drop
BLACKPINK|Blackpink,Black Pink|黑粉,黑粉乐队,黑粉红,粉墨,黑粉女团|DDU-DU DDU-DU,Kill This Love,How You Like That,Lovesick Girls,Boombayah,As If It's Your Last,Pink Venom,Shut Down,Ice Cream,Playing with Fire
TWICE|Twice|崔斯,特瓦,两次|Cheer Up,TT,Likey,What Is Love,Fancy,Feel Special,More & More,Alcohol-Free,Signal,Dance the Night Away
EXO|Exo|艾克索,伊克索,EXO男团|Growl,Love Me Right,Call Me Baby,Monster,Ko Ko Bop,Overdose,Tempo,Power,Wolf
BIGBANG|Big Bang|大爆炸,爆炸,BIGBANG组合|Fantastic Baby,Bang Bang Bang,Haru Haru,Last Dance,Blue,Loser,Bae Bae,Sober,Lies,If You
NewJeans|New Jeans|新牛仔裤,新牛仔,NewJeans|Hype Boy,Ditto,Super Shy,OMG,Attention,Cookie,ETA,Cool With You,How Sweet
IU|IU|李知恩,爱由,IU|Good Day,Palette,Celebrity,Blueming,Through the Night,Love Poem,Eight,You & I,Lilac,Hold My Hand
Red Velvet|Red Velvet|红丝绒,红色天鹅绒,Red Velvet|Red Flavor,Psycho,Bad Boy,Russian Roulette,Peek-A-Boo,Dumb Dumb,Happiness,Ice Cream Cake,Power Up
Psy|PSY|鸟叔,江南风格,朴载相|Gangnam Style,Gentleman,Daddy,That That,Hangover
Stray Kids|Stray Kids|迷途小孩,流浪儿童,Stray Kids|God's Menu,Back Door,Maniac,Thunderous,S-Class,Miroh
Justin Timberlake|JT|贾斯汀汀布莱克,贾斯汀·汀布莱克,贾斯汀|Cry Me a River,SexyBack,Mirrors,Can't Stop the Feeling,Rock Your Body,Suit & Tie,Say Something,What Goes Around
Pharrell Williams|Pharrell|法瑞尔威廉姆斯,法瑞尔,菲瑞尔|Happy,Get Lucky,Blurred Lines,Freedom,Come Get It Bae,Marilyn Monroe
Sam Hunt|Sam Hunt|山姆亨特,山姆·亨特|Body Like a Back Road,Take Your Time,House Party,Leave the Night On,Make You Miss Me
Elvis Presley|Elvis|艾维斯普雷斯利,猫王,埃尔维斯|Can't Help Falling in Love,Jailhouse Rock,Hound Dog,Love Me Tender,Suspicious Minds
Frank Sinatra|Sinatra|法兰克辛纳屈,弗兰克辛纳屈|My Way,Fly Me to the Moon,New York New York,Strangers in the Night
The Rolling Stones|Rolling Stones|滚石乐队,滚石|Satisfaction,Paint It Black,Angie,Start Me Up
Pink Floyd||平克弗洛伊德,平克佛洛伊德|Wish You Were Here,Another Brick in the Wall,Comfortably Numb,Time
Led Zeppelin||齐柏林飞船,齐柏林|Stairway to Heaven,Kashmir,Whole Lotta Love
U2||优涛,U二|One,With or Without You,Beautiful Day,Vertigo
Metallica||金属乐队,金属制品|Nothing Else Matters,Enter Sandman,One
AC/DC|ACDC|交流直流|Back in Black,Highway to Hell,Thunderstruck
Aerosmith||史密斯飞船,爱斯史密斯|I Don't Want to Miss a Thing,Dream On,Crazy
Journey||旅程乐队|Don't Stop Believin'
Fleetwood Mac||佛利伍麦克|Dreams,Go Your Own Way
Sting||史汀,斯汀|Shape of My Heart,Englishman in New York,Fields of Gold
Stevie Wonder||史提夫汪达,史蒂夫旺德|I Just Called to Say I Love You,Superstition,Isn't She Lovely
Lionel Richie||莱昂纳尔里奇,莱诺里奇|Hello,All Night Long,Say You Say Me
George Michael||乔治迈克尔|Careless Whisper,Faith,Last Christmas
Billy Joel||比利乔,比利乔尔|Piano Man,Uptown Girl,Just the Way You Are
John Lennon||约翰列侬,约翰蓝侬|Imagine,Jealous Guy,Woman
Bob Marley||鲍勃马利|No Woman No Cry,One Love,Three Little Birds,Redemption Song
Michael Bolton||迈克尔波顿,麦可波顿|When a Man Loves a Woman,How Am I Supposed to Live Without You
Richard Marx||理查马克思,李察马克思|Right Here Waiting,Endless Summer Nights
Roxette||罗克塞特|It Must Have Been Love,Listen to Your Heart,The Look
a-ha|A-ha||Take On Me,The Sun Always Shines on TV
Cyndi Lauper||辛迪劳帕|Girls Just Want to Have Fun,Time After Time
Savage Garden||野人花园|Truly Madly Deeply,I Want You,To the Moon and Back
Alanis Morissette||艾拉尼斯莫里塞特|You Oughta Know,Ironic,Thank U
Shania Twain||仙妮亚唐恩,仙妮亚|You're Still the One,Man! I Feel Like a Woman,From This Moment On
Kelly Clarkson||凯莉克莱森|Since U Been Gone,Stronger,Because of You
P!nk|Pink|粉红佳人,碧妮|So What,Just Give Me a Reason,Try
Christina Aguilera||克里斯蒂娜阿奎莱拉,克莉丝汀阿奎莉娜|Genie in a Bottle,Beautiful,What a Girl Wants
Jessie J||洁西杰|Price Tag,Domino,Bang Bang
Meghan Trainor||梅根特瑞娜|All About That Bass,Lips Are Movin,No
Sabrina Carpenter||莎布莉娜卡彭特,萨布丽娜卡彭特|Espresso,Please Please Please,Feather,Nonsense
Ellie Goulding||艾丽古尔丁,艾莉高登|Love Me Like You Do,Burn,Lights,Anything Could Happen
Lana Del Rey||拉娜德雷,拉娜德蕾|Summertime Sadness,Young and Beautiful,Video Games,Born to Die
Lorde||罗德|Royals,Team,Green Light
Gotye||高堤耶|Somebody That I Used to Know
OneRepublic||一世共和,共和世代|Counting Stars,Apologize,Secrets,I Lived
The Script||剧本乐团|Breakeven,Hall of Fame,The Man Who Can't Be Moved
Train||火车乐团|Hey Soul Sister,Drops of Jupiter,Marry Me
Snow Patrol||雪巡乐队|Chasing Cars,Run
Keane||基恩|Somewhere Only We Know,Everybody's Changing
Daniel Powter||丹尼尔鲍尔特|Bad Day
James Blunt||詹姆斯布朗特,詹姆士布朗特|You're Beautiful,Goodbye My Lover,Same Mistake
Jason Derulo||杰森德鲁洛|Whatcha Say,Talk Dirty,Want to Want Me,Swalla
Mark Ronson||马克朗森|Uptown Funk,Nothing Breaks Like a Heart
Wiz Khalifa||维兹卡利法|See You Again,Black and Yellow
Lil Nas X||小纳斯|Old Town Road,Montero,Industry Baby
Benson Boone||班森布恩|Beautiful Things,In the Stars
Teddy Swims||泰迪斯威姆斯|Lose Control,The Door
Noah Kahan||诺亚卡汉|Stick Season,Dial Drunk
Tones and I||东斯与我|Dance Monkey,Never Seen the Rain
Joji||乔吉|Slow Dancing in the Dark,Glimpse of Us,Sanctuary
Clean Bandit||干净土匪|Rather Be,Symphony,Rockabye
Tom Odell||汤姆奥德尔|Another Love
Hozier||霍泽|Take Me to Church,Too Sweet
The Cranberries||小红莓乐队,小红莓|Zombie,Linger,Dreams
The Corrs||可儿乐团,柯儿乐团|Breathless,Runaway,Only When I Sleep
Enya||恩雅|Only Time,Orinoco Flow,May It Be
Norah Jones||诺拉琼斯|Don't Know Why,Come Away with Me
Michael Buble||迈克尔布雷,麦可布雷|Home,Haven't Met You Yet,Feeling Good
Josh Groban||乔许葛洛班|You Raise Me Up,To Where You Are
Andrea Bocelli||安德烈波切利,安德烈波伽利|Time to Say Goodbye,Con te partiro
Ava Max||艾娃麦克斯|Sweet but Psycho,Kings and Queens
Anne-Marie|Anne Marie||2002,Ciao Adios,Friends
Bebe Rexha||碧比蕾克莎|I'm a Mess,Meant to Be
Zayn|Zayn Malik||Pillowtalk,Dusk Till Dawn
Niall Horan||尼尔霍兰|This Town,Slow Hands
Fall Out Boy||暴走男孩|Sugar We're Goin Down,Centuries
Panic! at the Disco||迪斯可惊魂|High Hopes,I Write Sins Not Tragedies
Paramore||帕拉摩尔|Misery Business,Still Into You,Ain't It Fun
My Chemical Romance||我的化学浪漫|Welcome to the Black Parade,Helena
Evanescence||伊凡塞斯|Bring Me to Life,My Immortal
Simple Plan||简单计划|Welcome to My Life,Perfect
blink-182|Blink 182||All the Small Things,I Miss You,What's My Age Again
Nickelback||尼克尔贝克|How You Remind Me,Photograph
3 Doors Down||三门倒数|Kryptonite,Here Without You
Muse||缪斯乐队|Uprising,Supermassive Black Hole
Arctic Monkeys||北极猴子|Do I Wanna Know,R U Mine,505
Twenty One Pilots||二十一个飞行员,二十一名飞行员|Stressed Out,Ride,Heathens
Conan Gray||柯南格雷|Heather,Maniac
Laufey||劳菲|From the Start,Valentine
Kendrick Lamar||肯卓克拉马|HUMBLE.,Not Like Us,Swimming Pools
Travis Scott||崔维斯史考特|Sicko Mode,Goosebumps
Daddy Yankee||老爹洋基|Gasolina,Con Calma
Bad Bunny||坏痞兔,坏兔子|Dakiti,Me Porto Bonito,Titi Me Pregunto
J Balvin||杰巴文|Mi Gente,Ginza
ROSE|Rosé,Rose Park|罗洁,朴彩英|APT.,On the Ground,Gone
LISA|Lalisa|莉莎,丽莎|Money,Lalisa
aespa||爱斯派|Supernova,Next Level,Spicy
TAEYANG||太阳|Eyes Nose Lips,Wedding Dress
Girls' Generation|SNSD|少女时代|Gee,Genie,Into the New World
Super Junior||超级新星|Sorry Sorry,Mr. Simple
Wonder Girls||奇迹女孩|Nobody
2NE1||两个一|I Am the Best,Can't Nobody,Lonely
Utada Hikaru|宇多田光|宇多田ヒカル,宇多田|First Love,Automatic,Flavor of Life
YOASOBI||约阿索比|夜に駆ける,アイドル,群青,怪物
Yonezu Kenshi|米津玄师|米津玄是,米津玄史|Lemon,感电,Kick Back,Flamingo
Official HIGE DANdism|Official髭男dism|胡子男|Pretender,Subtitle,I LOVE...
King Gnu||皇后格努|白日,Teenager Forever,一途
Aimer||艾梅|残响散歌,Ref:rain,茜さす
LiSA||莉莎莉莎|紅蓮華,炎,Unlasting
Boyz II Men||男孩二男人|End of the Road,I'll Make Love to You
TLC||缇尔西|No Scrubs,Waterfalls
Destiny's Child||命运天使,天命真女|Say My Name,Survivor,Bootylicious
Janet Jackson||珍娜杰克逊,珍妮杰克逊|That's the Way Love Goes,Together Again
Prince||王子|Purple Rain,Kiss
David Bowie||大卫鲍伊|Heroes,Space Oddity,Let's Dance
Rick Astley||瑞克艾斯利|Never Gonna Give You Up
Bonnie Tyler||邦妮泰勒|Total Eclipse of the Heart
Toto||多多乐团|Africa,Rosanna
Foreigner||外国人乐团|I Want to Know What Love Is,Cold as Ice
Simply Red||简单红|Holding Back the River,Stars
John Denver||约翰丹佛|Take Me Home Country Roads,Annie's Song
Kenny Rogers||肯尼罗杰斯|Lady,The Gambler
Dolly Parton||桃莉巴顿|Jolene,9 to 5
Simon and Garfunkel|Simon & Garfunkel|赛门与葛芬柯|The Sound of Silence,Bridge Over Troubled Water,Scarborough Fair
Louis Armstrong||路易斯阿姆斯特朗|What a Wonderful World
Ray Charles||雷查尔斯|Hit the Road Jack,Georgia on My Mind
Nat King Cole||纳京高|Unforgettable
Barry Manilow||贝瑞曼尼洛|Mandy,Could It Be Magic
The Kid LAROI|Kid Laroi|小孩拉洛伊|Stay,Without You
Dean Lewis||迪恩刘易斯|Be Alright,Waves
Rag'n'Bone Man|Rag N Bone Man|拉格恩邦曼|Human,Skin
Khalid||卡利德|Location,Young Dumb and Broke,Talk
Ne-Yo|Neyo|尼尤|So Sick,Closer
Akon||阿肯|Smack That,Lonely,Don't Matter
Flo Rida||佛罗里达,弗洛里达|Low,Right Round,Whistle
Black Eyed Peas||黑眼豆豆|I Gotta Feeling,Where Is the Love,Boom Boom Pow
50 Cent||五十分,50分|In Da Club,Candy Shop
Sean Paul||尚保罗|Temperature,Get Busy
Shaggy||沙吉|It Wasn't Me,Angel
`;
  var PYT = 'a:吖啊嗄腌锕阿|ai:乃呃哀哎唉嗌嗳噫埃嫒挨捱暧爱瑷癌皑矮砹碍艾蔼锿隘霭|an:俺埯安岸干庵按揞暗案桉氨犴盒胺谙铵鞍鹌黯|ang:仰昂盎肮|ao:傲凹嗷嚣坳奥媪岙廒懊拗敖澳熬燠獒翱聱螯袄遨鏊鏖骜鳌|ba:八叭吧坝岜巴扒把拔捌捭杷湃灞爸疤笆粑罢耙芭茇菝跋钯霸靶魃鲅|bai:伯佰呗拜捭排掰摆擘柏白百稗败|ban:伴办半坂彬扮扳拌搬斑板版班瓣瘢癍绊舨般豳辨钣阪颁|bang:傍帮梆棒榜浜磅绑膀蒡蚌螃谤邦镑|bao:保刨剥勹包呆堡孢宝报抱暴曝瀑炮煲爆胞苞葆薄袍裒褒褓豹趵雹饱鲍鸨龅|bei:俾倍北卑呗备孛悖悲惫杯波焙狈碑碚背臂菩葡蓓被褙贝跋辈邶鐾钡陂鞴鹎|ben:体坌夯奔本畚笨苯贲锛|beng:俸唪嘣堋崩抨榜泵甏甭绷蚌蹦迸|bi:仳俾匕卑吡哔埤壁妣婢媲嬖币幅庇庳弊弼彼必愎拂敝服枇檗殍比毕毖毙泌滗濞狴璧畀痹瞥碧秕秘笔筚箅篦肥臂舭芘荜荸萆蓖蔽薜虑被裨襞贲跛跸辟逼避鄙铋闭陛陴馥髀鼻|bian:便匾卞变封弁忭扁拚汴煸砭碥稹窆笾缏编苄蝙褊贬辨辩辫边遍鞭鳊|biao:剽婊嫖彪杓标漂灬瘭膘表裱鏖镖镳飑飙飚骠髟鳔|bie:别憋捌撇瘪蔽蹩鳖|bin:份傧宾彬摈斌槟殡浜滨濒玢缤膑豳镔髌鬓|bing:丙兵冫冰屏并拼摒枋柄槟炳燹病禀秉邴饼|bo:亳伯剥勃募博卜啵孛帛怕拍拔拨搏播擗擘柏檗泊波渤潘爆玻白百礴箔簸簿脖膊舶艴菠蒲蕃薄薜蘖趵跑跛踣钵钹铂饽驳魄鲅鹁|bu:不卜卟哺埔埠堡布怖拊捕晡步瓿簿补逋部醭钚钸附|ca:嚓擦礤|cai:彩才材猜睬菜蔡裁财踩采|can:参孱惨惭掺残灿璨粲蚕餐骖黪|cang:仓伧沧臧舱苍藏|cao:嘈屮操曹槽漕澡糙艚艹草螬造|ce:侧册厕恻测策赦|cen:参岑涔|ceng:僧噌增层曾蹭|cha:刹叉喳嚓姹察岔差插搽杈查楂槎檫汊猹碴苴茬茶荼衩诧锸镲馇|chai:侪差拆搓柴瘥虿豺钗|chan:产兔冁单厘婵嬗孱廛忏掺搀潺澶禅缠羼蒇蝉蟾觇谄谗躔铲镡阐颤馋骣|chang:伥倘倡偿厂唱场娼嫦尚尝常徜怅惝敞昌昶氅淌猖畅肠苌菖裳长阊鬯鲳|chao:剿吵嘲巢怊抄晁朝潮炒焯绰耖超钞|che:坼宅尺屮彻扯拆掣撤斥澈砗车|chen:伧嗔堪填宸尘帘忱抻晨枕榇沈沉湛琛疹眈碜称肜胂臣衬谌谶趁辰郴陈龀|cheng:丞乘净呈噌城埕塍嵊惩成承撑敞晟枨柽樘橙澄盛盯瞠秤称程蛏裎诚逞郢酲醒铖铛骋|chi:侈傺匙叱吃哆哧啻喜嗤坻墀媸尺弛彳抬拖持搋敕斥柢池治炽痴瘛眙眵离移笞篪翅耻胝芪茌茬莉蚩螭褫豉赤踅踟迟郗饬驰魑鸱齿|chong:充冲宠崇忡憧涌潼烛盅种舂艟茧茺虫重铳|chou:丑仇俦妯帱惆愁扭抽揄溴畴瘳瞅稠筹绸臭踌酬雠|chu:亍储出刍初助厨处怵憷搐杵柠楚楮樗橱涂淑滁畜矗础硫絮绌蜍褚触蹰躇锄除雏黜|chuai:啜嘬揣搋膪踹|chuan:串传喘巛川惴掾椽氚穿舛舡船遄钏|chuang:创囱幢床怆疮窗舂葱闯|chui:吹垂捶棰椎槌炊锤陲|chun:唇春椿淳纯肫莼蝽蠢醇鹑|chuo:促啜戳斫簇绰荃踔踱躇辍辶醛龊|ci:伺兹刺司呲嵯慈柴次此滋瓷疵磁祠粢糍茈茨蚝螅词赐趑辞雌鹚|cong:丛从偬匆囱枞淙琮璁窗聪苁葱骢|cou:凑奏揍楱腠蔟辏|cu:促卒徂戚槭殂猝簇粗蔟趣蹙蹴酢醋|cuan:撺攒汆爨窜篡蹿镩|cui:催啐察崔悴摧榱毳淬璀瘁粹翠脆萃隹|cun:存寸忖村皴|cuo:厝嵯挫措搓撮昔最痤瘥矬磋脞蹉锉错鹾|da:哒嗒塌塔大妲怛打搭沓疸瘩笪答耷褡达靼鞑|dai:代傣呆呔埭大岱带待怠戴歹殆毒玳甙绐袋贷迨逮逯隶骀黛|dan:丹但儋单啖弹忱怛惮憾担掸旦檐殚氮淡澶澹疸瘅眈石箪耽聃胆膻萏蛋蜒詹诞赕郸|dang:党凼噹宕当挡档砀荡菪裆谠铛|dao:倒刀刂到受叨导岛帱忉忑悼捣氘焘盗祷稻纛蹈道|de:地底得德登的锝陟|dei:得|deng:凳噔嶝戥橙澄灯登瞪磴等簦蹬邓镫|di:低啻嘀地坻堤娣嫡帝底弟抵提敌柢棣氐涤滴狄的睇砥碲笛第籴缔羝翟荻蒂觌诋谛蹄迪逐递逮邸镝頔骶|dia:嗲|dian:佃典坫垫埝奠巅店惦拈掂殿淀滇点玷电甸癜癫碘簟蜓踮钿阽靛颠|diao:佻倜凋刀刁叼吊掉碉莜蜩调貂跳踔钓铞铫雕鲷鸟|die:佚叠喋嗲垤堞揲涉渫爹牒瓞碟窒耋至蝶褶谍跌踢蹀迭鲽|ding:丁仃叮啶定汀灯玎町疔盯碇耵腚葶订酊钉铤锭顶鼎|diu:丢铥|dong:东侗冬冻动咚垌岽峒恫懂栋桐氡洞甬硐筒胨胴董酮鸫|dou:兜投抖斗痘窦窬篼蔸蚪读豆逗逾都钭陡|du:嘟土堵妒度杜椟橐毒渎渡牍犊独督睹碡竺笃纛肚芏蠹读赌都镀顿髑黩|duan:断椴段煅短端簖缎锻|dui:兑堆对怼憝敦碓追镦队|dun:吨囤墩敦沌炖盹盾砘礅豚趸蹲遁钝镦顿|duo:剁咄哆哚垛堕多夺度惰捶掇揣朵杂柁棰沱缍舵裰跺踱躲酡铎陀隋驮|e:俄厄呃哦啊噩垩娥婀屙峨恶愕扼曷歹疴硪胺腭苊莪萼蛾讹谔轭遏邑鄂锇锷阏阿隘颚额饿鳄鹅鹗|ei:诶|en:恩摁蒽|er:二佴儿尔洱珥而耳贰迩铒饵鲕鸸|fa:乏伐发垡法珐砝筏罚阀|fan:凡反帆幡梵樊泛烦燔犯畈番矾繁翻范蕃藩蘩蟠袢贩蹯返钒饭|fang:仿匚坊妨彷房放方枋纺肪舫芳访邡钫防鲂|fei:匪吠啡妃废怫悱扉斐榧沸淝狒痱砩祓篚绯翡肥肺腓芾菲蜚裴诽费镄霏非飞鲱|fen:份偾分匪吩坟奋奔忿愍愤扮棼氛汾瀵焚燔玢盼粉粪纷芬酚鲼鼢|feng:丰俸冯凤唪奉封峯峰捧枫沣泛烽疯砜缝葑蜂讽逄逢酆锋风|fo:佛|fou:不否缶|fu:仅付伏佛俘俯傅凫副匐呋咐哺复夫妇孚孵宓富市幅幞府弗彳怀怫扶抚拂拊掊敷斧服桴氟沸浮涪溥滏父甫砩祓福稃符绂绋缚罘肤脯腐腑腹艴芙芾苻茯莆莩菔蚨蜉蝠蝮袱覆讣负赋赙赴趺跗辅辐郛釜阜阝附鞴馥驸鲋鳆麸黻黼|ga:伽呷咖嘎噶夹尕尜尬戛旮胳钆|gai:丐垓戤改概汽溉盖胲芥该赅钙陔骸|gan:个乾坩奸尴干感擀敢旰杆柑橄汗泔淦澉甘疳矸秆竿绀肝苷赣赶酐|gang:亢伉冈刚岗戆扛抗杠港筻纲缸罡肛钢|gao:告咎搞杲槁槔浩皋睾稿篙糕缟羔膏蒿藁诰郜锆镐高|ge:个介仡割可各合咯哥哿嗝噶圪塥屹戈搁搿格歌疙盖硌纥胳膈舸菏葛虼蛤袼铬镉阁隔革颌骼髂鬲鸽|gei:给|gen:亘哏根痕艮茛跟|geng:哽埂庚更梗硬绠羹耕耿赓邢颈鲠|gong:供公共功咣宫工巩廾弓恭拱攻杠汞珙紅红肱蚣蛩觥贡躬龚|gou:佝勾句垢够媾岣彀拘构枸沟狗笱篝缑苟觏诟购遘钩鞲|gu:估古呱咕哌嘏固姑孤崮故枯梏毂汩沽滑牯牿痼瞽箍罟股胍臌苦菇菰蛄蛊觚诂谷贾轱辜酤钴锢雇顾骨骰鲴鸪鹄鹘鼓|gua:刮剐卦呱寡括挂栝瓜聒胍舌褂诖鸹|guai:乖怪拐掴|guan:串倌关冠官惯掼斡棺涫灌盥管纶罐莞菅观贯馆鳏鹳|guang:光咣广恍桄横潢犷胱逛|gui:傀刽刿匦匮哇圭妫娃宄庋归撅晷柜桂桅桧概洼炅炔瑰癸皈硅祈簋规诡贵跪蹶轨闺鬼鲑鳜龟|gun:丨棍混滚磙绲衮辊鲧|guo:划呙囗国埚崞帼掴果椁活涡猓聒虢蜮蜾蝈蠃裹过郭锅馘|ha:呵哈獬虾蛤铪|hai:亥咳咴嗨孩害氦海胲还醢骇骸|han:函厂含喊寒嵌悍感憨憾捍撖撼旰旱晗汉汗泔涵淦澉瀚焊焓犴甘矸罕翰菡蚶邗邯酣阚韩顸颔鼾|hang:吭夯巷杭桁沆炕狼珩绗肮航行酐颃|hao:号嗥嚆嚎壕好妞昊毫浩濠灏皋皓睾耗蒿薅蚝豪貉郝镐颢|he:何劾合吓呵和哈喝嗑嗬壑害曷核河洽涸盍盒硅禾纥翮苛荷菏藿蚵蝎褐诃貉贺赫阂阖霍颌鹤|hei:嗨嘿黑|hen:哏很恨掀狠痕艮|heng:亨哼恒桁横珩蘅衡|hng:哼|hong:共哄宏弘汪泓洚洪港烘紅红荭蕻薨虹訇讧轰闳鸿黉|hou:侯候厚后吼喉堠後猴瘊篌糇逅骺鲎|hu:乎互冱呼和唬唿囫壶岵弧忽怙惚戏户戽扈护斛核槲沪浒湖滹烀煳狐猢琥瑚瓠祜笏糊羽胡芦芴葫虍虎蝴觳许轷醐雇鹄鹕鹘鹱|hua:侉划劐化华叱哗嬅找敌桦滑猾画砉稞花華话豁铧骅|huai:喟坏坯徊怀槐淮踝|huan:唤圜垸奂宦寰幻患换援擐桓欢洹浣涣漶灌焕獾环瑗痪皖眩缓缳脘萑豢还逭郇锾鬟鲩|huang:凰幌徨恍惶慌晃湟潢煌璜癀皇磺篁簧肓芒茫荒蝗蟥谎遑隍鳇黄|hui:会卉咴哕喙回堕彗徊徽恚恢悔惠慧挥晖晦桧毁汇洄浍涣溃灰烩珲皓眭睢秽绘缋茴荟蕙虫虺蛔蟪讳诙诲贿辉隳麾|hun:婚捆昆昏棍浑混溷珲荤诨阍馄魂|huo:伙劐化嚯壑夥惑或攉活火灬瓠砉祸耠获藿蠖豁货越钬锪镬霍|ji:丌乩亟伎佶倚偈其冀几击剂剞卟即厝及叽吉咭哜唧圾基墼奇妓姬嫉季寂寄居屐岌嵇嵴己彐忌急悸戟戢技挤掎揖既暨期机极棋棘楫殛汲洁洎济激犄猗玑畸畿疾瘠瘵睽矶祭积秸稷稽笄笈箕籍系级纪给继绩缉羁肌脊脔芨芰荠萁蒺蓟蕺藉虮觊计讥记诘赍跻跽辑迹郅际集霁革饥骥髻鲚鲫鸡麂齐齑|jia:价伽佳假加嘉嘏夏夹嫁家岬恝戛拮挟揩暇架枷柙浃珈甲痂瘕稼笳胛茄荚葭蛱袈袷贾跏迦郏钾铗镓颊驾骱|jian:件俭健僭兼减前剑剪咸囝坚奸尖建戋戬拣捡搛枧柬检楗槛歼毽沮浅涧渐湔溅煎牮犍监睑硷碱笕笺简箭箴缄缣翦肩腱舰艰茛茧荐菅蒹裥见謇谏谫贱趼践踺蹇鉴锏键间鞯饯鲣鹣|jiang:僵匠奖姜将强桨江洚浆犟疆礓糨绛缰耩茳蒋虹讲豇酱降|jiao:交佼侥僬剿叫叽咬噍嚼妖姣娇峤徼挢搅教敫校椒浇湫激焦爝狡皎矫礁窖绞缴胶脚艽茭菽蕉蛟觉角跤轿较郊酵醮铰饺骄鲛鹪|jie:亥介价借假偈偕劫卩唧喈嗟圾她姐婕孑家届戒截担拮捷接揭暨杰桀桔楷洁渴界疖疥皆睫砝碣祖秸竭籍结羯节芥藉蚧街解讦诘诫阶颉骱髻鲒|jin:仅今劲卺吟噤堇妗尽巾廑斤晋槿津浸烬瑾矜禁筋紧缙荩衿襟觐谨赆近进金钅锦靳馑|jing:井京儆兢净刭劲境婧弪径惊憬敬旌景晶檠泾獍痉睛竞竟箐粳精经肼胫腈茎荆菁蜻警迳镜阱青靓靖静颈鲸|jiong:冂坷垧扃炅炯窘迥|jiu:久九僦厩咎啾噍就揪救旧柩桕灸玖疚究纠臼舅赳酒阄韭鬏鸠鹫|ju:且举俱倨具剧句告咀姐娶局居屦巨惧拒拘拱据掬枸柜桔椐榉榘橘沮渠炬犋狙琚疽瞿矩租窭聚苣苴莒菊菹蘧蛆裾讵趄足距踞踽车遽鄹醵钜锔锯雎鞠鞫飓驹龃|juan:倦劵卷圈娟捐擐桊泫涓狷甄眷绢蕊蜷蠲身鄄锩镌隽鹃|jue:乙倔决劂厥嗟噘噱嚼孓屈崛抉掘撅攫柽桷梏橛爝爵狂獗珏矍穴绝脚蕞蕨蛙蠼觉角觖诀谲蹶镢|jun:俊军匀君均峻捃旬浚皲睃竣筠菌訇郡钧隽骏麇龟|ka:佧卡咔咖咯喀胩|kai:凯剀劾垲岂开忾恺慨揩楷溘蒈铠锎锴雉|kan:侃凵刊勘喊坎堪戡槛看瞰砍莰阚龛|kang:亢伉坑奋康慷扛抗杭沆炕糠荒钪闶|kao:尻拷栲槁烤犒考铐靠|ke:克刻可咳喀嗑坷壳客岢恪柯棵氪渴溘珂疴盍瞌碣磕科稞窠缂苛蚵蝌课轲钶锞颏颗骒髁|kei:刻|ken:啃垠垦恳肯裉龈|keng:吭坑忐硎铿|kong:倥孔崆恐控穹空箜腔|kou:佝刳口叩寇彀扣抠眍筘芤蔻|ku:刳古哭喾圣堀库挎掘枯窟绔苦裤跨酷骷|kua:侉垮夸挎胯華跨髁|kuai:会侩哙块快浍狯筷脍蒯郐魁|kuan:完宽棵款髋|kuang:兄况匡呈哐圹夼旷枉框湟狂眶矿磺筐纩诓诳贶逛邝|kui:亏傀匮喟喹夔奎岿悝愦愧揆暌溃盔睽窥篑缺聩葵蒉蝰觖跬踩逵隗馈馗魁|kun:卵困坤悃捆昆琨醌锟阃髡鲲|kuo:廓扩括蛞适阔|la:剌啦喇垃拉摺旯瘌砬腊落蓝蜡辣邋|lai:崃徕来涞濑癞睐籁莱赉赖铼黧|lan:兰啉婪岚懒懔拦揽斓栏榄滥漤澜烂篮缆罱蓝褴览谰郴镧阑|lang:啷廊朗榔浪狼琅稂羹莨蒗螂踉郎锒阆|lao:佬僚劳唠姥崂捞撩栳涝潦烙牢獠痨络老耢酪醪铑铹|le:乐了仂勒叻嘞泐肋鳓|lei:儡勒嘞垒嫘擂檑泪磊类累缧羸耒肋蕾诔酹镭雷|leng:冷塄愣棱楞|li:丽仂位例俐俚俪傈列利力励历厉厘叻吏呖哩唳喱坜娌嫠悝戾捩李枥栎栗梨沥泣溧漓澧犁狸猁珞理璃疠疬痢砬砺砾礼离立笠篥篱粒粝缡罹翮苈荔莅莉蓠藜蛎蜊蠡詈跞轹逦郦醴里锂隶雳霾骊鬲鲡鲤鳢鹂黎黧|lia:俩|lian:令奁帘廉怜恋搛敛楝殓涟潋濂炼琏瞵练羸联脸膦臁苓莲蓮蔹蠊裢裣连链镰零鲢|liang:两亮俩凉墚惊晾梁椋粮粱良莨谅踉辆量靓魉|liao:了佬僚嘹寥寮尥廖撂撩料潦燎獠疗缭聊蓼辽钌镣鹩|lie:例冽列劣咧埒捩栗洌烈猎裂趔躐邋鬣|lin:临任凛吝啉嶙廪懔拎林檩淋琳瞵磷粼膦蔺赁躏辚遴邻霖鳞麟|ling:令伶冷凌另呤囹岭怜拎柃棂棱泠灵玲瓴磷绫羚翎聆苓菱蛉酃铃陵零领鲮龄|liu:六刘旒柳榴泖流浏游溜熘琉留瘤硫碌绺聊遛鎏锍镏陆馏骝鹨|long:咙垄垅弄拢栊泷珑癃砻窿笼聋胧茏陇隆龙|lou:偻喽娄嵝搂楼漏牢瘘篓耧蒌蝼镂陋露髅|lu:六卢卤噜垆庐录戮掳撸栌橹氇泸渌漉潞炉璐瘳碌禄簏绿胪舻芦蓼虏谷赂路轳辂辘逯镥陆露颅鲁鲈鸬鹭鹿麓|luan:乱卵娈孪峦挛栾滦脔銮鸾|lun:仑伦囵抡沦纶论轮|luo:倮捋摞果格椤泺洛漯烙猓猡珞瘰硌箩络罗脶荦萝落蜾螺蠃蠡袼裸跞路逻酪锣镙雒骆骡|lv:侣偻吕屡履律捋旅榈氯滤率稆累绿缕膂虑褛铝闾驴鹿|lve:掠略锊|m:呒|ma:吗唛嘛妈嬷抹摩杩犸玛码蚂蟆貊靡马骂麻麽|mai:买劢卖哩唛埋派脉荬迈霾麦|man:埋墁幔幕慢曼满漫熳瞒缦蔓蛮螨谩镘鞔颟馒鳗|mang:忙朦氓漭盲瞢硭芒茫莽蟒邙|mao:侔冒勖卯峁帽懋描旄昴毛泖牦猫瑁瞀矛耄耗茂茅茆蛑蝥蟊袤貌贸铆锚髦|me:么末|mei:味坶墨妹媒媚寐嵋昧枚某梅楣每没浼湄煤猸玫眉糜美莓袂谜酶镁镅霉魅鹛|men:们懑扪焖钔门闷鞔|meng:勐孟懵明朦梦檬氓猛甍盟瞑瞢礞艋艨萌蒙虻蜢蟊蟒蠓锰|mi:冖咪嘧宓密幂幺弥弭敉汨泌溟猕眯祢秘米糜糸縻脒芈蘼蜜觅谜谧迷醚靡麋|mian:免冕冥勉娩宀棉沔泯渑湎眄眠绵缅腼面黾|miao:吵喵妙庙描杪淼渺猫眇瞄秒缈缪苗藐蜱邈鹋|mie:乜咩咪灭篾蔑蠛|min:岷悯愍抿敏旻民汶泯玟珉皿眠缗苠闵闽鳘黾|ming:冥名命明暝溟皿盟瞑茗萌螟酩铭鸣|miu:谬|mo:万佰冒勿嘿墨嫫嬷寞帕抹摩摸摹无末模殁没沫漠瘼磨秣耱脉膜茉莫蓦藐蘑蟆袜谟貊貌貘镆陌馍魔麽默|mou:件侔厶哞婺某毋牟眸缪蛑袤谋鍪|mu:亩仫募坶墓姆姥幕慕拇暮木模母毪沐牟牡牧目睦穆苜莫钼|n:嗯|na:内南呐呶哪娜拿捺箬纳肭衲那钠镎|nai:乃佴奈奶柰氖耐艿萘鼐|nan:冉南喃囝囡楠男罱腩蝻赧难|nang:囊囔攮曩馕|nao:呶垴孬恼挠淖猱瑙硇脑蛲铙闹|ne:呐呢哪疒疔讷|nei:内馁|nen:嫩恁枘|neng:而耐能|ng:唔嗯|ni:伲你倪匿呢坭妮尼嶷怩慝拟旎昵泥溺猊睨祢腻逆铌霓鲵|nian:埝年廿念拈捻撵碾粘蔫辇辗鲇鲶黏|niang:娘酿|niao:嬲尥尿脲茑袅鸟|nie:乜倪啮嗫囡孽幸捏捻泥涅聂臬蘖蹑镊镍陧颞|nin:您|ning:佞冰凝咛宁年拧攘柠泞狞甯疑聍|niu:妞忸扭拗牛狃纽蚴钮|nong:侬农咔哝弄浓脓|nou:耨|nu:努奴孥帑弩怒肭胬褥驽|nuan:暖暧|nuo:傩喏娜懦挪掉搦糯诺那锘需|nv:女恧狃胬衄钕|nve:疟虐|o:哦喔噢|ou:偶区呕怄握欧殴沤渥瓯耦藕讴鸥|pa:叭吧啪帕怕扒把杷爬琶筢耙芭葩趴钯|pai:俳哌徘拍排派湃牌脾蒎迫|pan:伴判半卞叛弁彦扳拌拚攀槃泮潘爿片畔番皤盘盼磐胖般蟠袢襻蹒|pang:乓仿傍庞彭彷房方旁滂磅耪胖膀蒡螃逄|pao:刨包匏咆庖抛抱泡炮狍疱胞脬苞袍跑|pei:佩倍呸啡培妃帔旆沛淠肺胚茇蜚裴赔辔配醅锫陪霈|pen:吩喷汾湓盆|peng:嘭堋庄彭怦抨捧旁朋棚滂澎烹砰硼碰篷膨苹蓬蟛逢鹏|pi:丕仳僻副劈匹吡否啤噼圮坏坯埤媲屁帔庀庇庳扑批披擗枇比毗淠濞琵甓疋疲痞痦癖皮睥砒篦纰罴脾芘苤萆蚍蜱裨譬貔辟邳郫鄱铍陂陴霹鼙|pian:便偏平扁片犏篇缏翩胼蝙褊谝蹁骈骗|piao:剽嘌嫖朴殍漂瓢瞟票缥膘莩螵飘骠髟|pie:丿撇氕瞥苤|pin:匕品姘娉嫔拼榀泵牝聘贫频颦|ping:乒俜冯凭坪娉屏平枰瓶砰秤聘苹萍评鲆|po:剖叵坡婆泊泺泼珀皤破笸粕繁膊迫鄱钋钷霸颇魄|pou:剖培掊涪瓿裒踣部|pu:仆匍噗圃埔扑扶攴攵普暴曝朴氆浦溥濮瀑璞甫脯苻莆菩葡蒲谱蹼铺镤镨|qi:七丌乞亓亟企俟其凄切刺勤吃启嘁器圻奇契妻屺岂岐崎己弃忮忾恝憩戚技挈揭支旗期杞枝柒栖桤棋槭欹欺歧气汔汽沏泣淇溪漆琦琪甭畦畸砌碛示祁祈祺稽綦綮绮缉耆脐芑芪荠萁萋葺蕲蛴蜞讫起蹊迄颀骐骑鳍麒齐|qia:卡客恰掐洽葜袷髂|qian:乾仟佥倩凵前千堑岍嵌忏悭愆慊扦掮搴撖柑椠欠歉浅涔潜牵犍筋签箝纤缱肷腱芊芡茜荨虔褰谦谴赶迁遣钎钤钱钳铅阡骞黔|qiang:丬呛哐墙嫱将强戕戗抢控枪樯炝爿羌羟腔蔷蜣襁跄跫锖锵镪|qiao:乔侨俏劁壳峤峭巧悄愀愁憔招搞撬敫敲桥樵橇毳焦瞧硗硝窍缲翘荞蕉诮谯跤跷醮锹雀鞒鞘|qie:且切唼妾婕怯惬慊挈捷沏漆砌窃箧脞茄蕺趄郄锲|qin:亲侵勤吣嗪噙堇寝廑揿擒槿檎沁浸溱琴矜禽秦芩芹蓁螓衾衿覃钦锓|qing:亲倩倾卿圊声庆情擎晴檠氢氰清磬箐精綮罄苘蜻謦请轻青顷鲭黥|qiong:琼穷穹筇芎茕蛩跫邛銎|qiu:丘仇俅囚团巯惆愀楸氽求泅湫犰球秋糗艽虬蚯蝤裘赇逑遒邱邺酋馗鳅鼽|qu:劬区去取娶屈岖巨戌曲朐氍渠璩癯瞿磲祛苣蕖蘧蛆蛐蜡蠼衢觑诎趋趣躯遽阒鞠鞫駆驱鸲麴黢龋|quan:全券劝卷圈圳悛拳拴权栓桊泉犬犭獾畎痊筌绻荃蜷诠辁醛铨颧鬈|que:却悫攉榷炔瘸确缺舄觳阕阙雀鹊|qun:群裙逡遁麇|ran:冉染然燃苒蚺髯|rang:嚷壤攘瓤禳穰让|rao:娆扰桡绕荛饶|re:偌喏惹热若|ren:人亻仁仞任儿刃壬妊忍恁稔纫荏葚衽认轫韧饪|reng:仍戎扔穰耳艿|ri:日|rong:冗容嵘戎榕溶熔狨绒肜茸荣蓉蝾融隔|rou:揉柔糅肉蹂鞣|ru:乳儒入嚅女如孺月汝洳溽濡缛肉茹蓐薷蠕褥襦辱铷颥|ruan:朊濡软阮|rui:兑枘瑞睿芮蕊蕤蚋锐|run:润闰|ruo:偌弱惹溺箬芮若|sa:仨卅挲撒檫洒脎萨蔡趿飒|sai:噻塞思腮赛鳃|san:三伞叁散毵糁霰馓|sang:丧嗓搡桑磉颡|sao:哨埽嫂扫搔燥瘙缫缲臊骚鳋|se:啬塞寨涩瑟穑色铯|sen:森|seng:僧|sha:傻刹厦唼啥嗄杀杉歃沙煞痧砂纱莎裟铩霎鲨|shai:晒筛色酾|shan:儋删剡善埏姗嬗山彡扇掸擅杉栅檀汕潸煽珊疝禅缮膳膻舢芟苫蟮衫讪赡跚邓鄯钐闪陕骟鳝|shang:上伤商垧墒尚晌殇汤熵绱裳觞赏|shao:劭勺召哨少捎杓梢溲潲烧稍笤筲绍艄芍苕蛸裢邵鞘韶|she:佘厍奢射慑折拾揲摄歙涉滠猞畲睫碟社舌舍蛇蛞设赊赦麝|shei:谁|shen:什伸信吲呻哂娠婶审慎抻椹沈深渖渗甚申矧砷神糁绅肾胂莘葚蜃诜谂身震|sheng:丞乘冼剩升圣垩声姓媵嵊昇晟渑牲生甥盛省眚笙绳胜|shi:世事什仕似使侍势匙十史唑嗜嘘噬埘士失始实室寺尸屎峙市师式弑彖恃拭拾斯施时是柿殖氏液湿炻狮矢石示礻筮肢舍舐莳蓍虱蚀螫视誓识试诗谥豉豕贳赫轼适逝郝酾释铈食饣饰驶鲥鲺|shou:兽受售守寿手扌授收熟狩瘦绶艏首|shu:书俞倏叔售塾墅姝孰属庶恕戍抒摅数暑曙术朱束杼枢树梳殊殳毹沭淑漱澍熟疋疏秫竖纾署腧舒菽蔬薯蜀赎输述透野黍鼠|shua:刷唆唰涮耍|shuai:帅摔率甩蟀衰|shuan:拴栓汕涮踹闩|shuang:双孀泷淙爽霜|shui:水氵睡税说谁|shun:俊吮巛恂盾瞬舜顺|shuo:勺嗍嗽妁搠数朔槊溯濯烁硕蒴说铄|si:丝以伺似俟兕厕厮厶司咝嗣嘶四姒寺已巳徙思撕斯析死汜泗澌祀祠私笥糸纟缌耜肄肆菥蛳锶食饲驷鸶|song:凇宋崧嵩忪怂悚松淞竦耸菘讼诵送颂|sou:叟嗖嗽嗾搜擞敕族涑溲瞍艘薮螋锼飕馊|su:俗僳嗉嗖塑夙宿愫搬涑溯稣簌粟素缩肃苏蓿蔌觫诉谡速酥|suan:狻算蒜酸|sui:尿岁彗濉燧眭睢碎祟穗粹绥荽蓑虽谇遂邃隋随隧髓|sun:孙损榫狲笋荪跣隼飧餐|suo:些唆唢嗍嗦娑所抄挲桫梭沙琐睃索缩羧莎蓑衰锁|ta:他嗒塌塔太她它拓挞搭榻沓溻漯獭趿踏蹋遢铊闼鳎|tai:台呔太态抬汰泰炱肽胎能苔薹跆邰酞钛骀鲐|tan:但叹坍坛坦弹忐探摊昙檀毯滩潭澹炎炭痰瘫碳胆舔蕈袒覃谈谭贪郯钽锬镡|tang:倘傥唐堂塘帑惝搪棠樘汤淌溏烫瑭糖羰耥膛螗螳趟躺醣铴镗饧|tao:叨啕套挑掏桃洮涛淘滔焘绦萄讨逃陶韬饕鼗|te:匿式忑忒慝特铽|teng:滕疼腾藤誊|ti:体倜剃剔啼嚏堤屉弟悌惕提是替梯棣涕狄睇绨缇肆荑裼踢蹄达逖醍锑题鹈|tian:佃典吞嗔填天忝恬掭栝殄沾添滇甜田甸畋腆舔苫蚕蚺钿阗|tiao:佻姚挑条桃眺祧稠窕笤粜苕蜩调超跳迢髫鲦龆|tie:占帖怙萜蝶贴铁餮|ting:亭停厅听奠婷庭廷挺梃汀烃町艇莛葶蜓铤霆|tong:仝佟侗僮同嗵垌峒彤恫恸恿捅桐桶洞潼痛瞳砼硐童筒统茼通酮铜|tou:亠偷头愉投透钭骰|tu:余兔凸吐图土堍屠徒杜涂秃突荼菟跌途酴钍|tuan:团彖抟湍疃痪|tui:忒推煺脱腿蜕褪退颓|tun:吞吨吴囤屯暾氽炖窀臀褪豚饨|tuo:乇他佗唾坨妥它庹惰托拓拖柁柝椭橐池沱沲砣税箨脱跎迤酡铊陀驮驼鸵鼍|wa:佤凹哇娃娲挖洼瓦腽蛙袜鞋|wai:外崴歪|wan:万丸剜园娩婉完宛弯惋挽晚朊湾烷玩琬畹皖碗箢纨绾脘腕芄莞菀蔓蜿豌顽|wang:亡匡妄尢往忘惘旺望枉汪王皇网罔辋魍|wei:为于伟伪位倭偎卫危味唯喂囗围圩委威娓尉尾崴嵬巍帏帷微惟慰有未机桅沩洧涠渭潍炜煨猥猬玮畏痿立纬维胃艉芟苇荽萎葳蔚薇诿谓軎违逶遗闱阢隈隗韦韪魏鲔|wen:免刎吻愠文昧殁汶温玟璺瘟眼稳笏紊纹蚊问闻阌限雯|weng:嗡壅瓮翁蓊蕹|wo:倭卧喔夭幄我挝握斡杌沃涡渥瘟硪窝肟莴蜗龌|wu:乌五亡仵伍侮兀务勿午吴吾呒呜唔圬坞妩婺寤屋巫庑忤怃恶悟戊捂於旄无晤杌梧武毋母污浯焐物牾痦瞀舞芜芴蜈蝥诬误迕邬鋈钨阢雾骛鹉鹜鼯|xi:习僖兮卤吸咦咭唏喜嘻夕奚媳嬉屎屣嵇希席徙息悉惜戏撕既昔晰曦析栖樨檄欷歙汐洒洗浠淅溪烯熄熙熹牺犀猎玺皙矽硒禊禧稀穸粞系细羲翕腊膝舄舾茜菥葸蓰蜥蜴螅蟋袭裼西觋蹊郄郗醯铣锡阋隙隰饩鼷|xia:下侠匣厦吓呀呷哧夏岈峡押斜暇柙歃狎狭瑕瘕瞎硖罅葭虾辖遐霞黠|xian:仙先冼县咸妗娴嫌宪寰岘弦彡捍掀探显暹氙洗涎濂燹猃献现痫矣碱祆筅籼纤线羡肩腺舷苋莶藓蚬衔见贤跣跹酰铣锨锬闲限险陷霰馅鲜鹇黹|xiang:乡亨享像厢向响巷庠想橡洋湘相祥箱缃翔舡芗葙蟓襄详象镶降项飨饷香骧鲞|xiao:佼俏削叟号呼哓哮唬啸嚣姣孝宵小崤捎搜效晓枭枵校梢消淆潇爻狡硝笑筱箫绡肖胶芍茭萧蛸逍销霄骁魈|xie:些亵偕写勰协卸叶唏喈契屑廨懈挟接携撷斜械楔榍榭歇汁泄泻渫溉瀣燮獬绁缬耶胁薤蝎蟹血解谐谢豫跬躞迦邂邪隰鞋颉鲑|xin:信囟寻心忄忻新昕欣款歆芯莘薪衅辛鑫锌馨|xing:兴刑型姓幸形性悻惺擤星杏猩省研硎胜腥荇荥行邢醒陉饧|xiong:兄凶匈宪汹熊胸芎雄|xiu:休修咻嗅宿岫庥朽溴煦秀绣羞臭莠袖貅锈馐髹鸺|xu:休勖叙吁咻嘘圩墟婿序徐怵恤戌旭旮朐栩洫浒溆煦畜盱糈絮绪续肷胥芋蓄蓿虚许诩酗醑雩需须顼馘|xuan:亘儇券喧宣悬揎撰旋昕暄暖楦泫洵渲漩炫煊玄璇痃癣眩碹绚萱谖轩选铉镟|xue:削哮噱嚯学泶穴薛血谑踅雪靴鳕|xun:勋埙寻峋巡巽徇循恂悛旬曛梭殉汛洵浔浚潭熏狻獯窨荀荤荨蕈薰训讯询迅逊逡郇醺鑫驯鲟|ya:丫亚伢压吖呀哑垭娅岈崖御押揠札桠歇氩涯牙琊痖睚砑芽蚜衙讶轧迓邪雅鸦鸭|yan:严俨俺偃兖剡厌厣咽唁埏埯堰奄妍嫣宴岩崦巡广庵延彦恹掩揞晏檐殷氤沿洇涎淡淫淹湮滟演炎烟焉焰焱燕狠琰癌盐眼研砚筵罨羡胭腌艳芫菸蔫蜒衍言讠谚谳赝趼郾鄢酽铅闫阉阎阏阽雁颜餍验魇鼹|yang:仰佯养央徉怏恙扬昂映杨样殃氧泱洋漾炀烊疡痒秧羊英蛘阳鞅鸯|yao:么侥吆咬夭妖姚尧崤崾幺幼徭徼摇曜杳洮瀹爻珧瑶由疟窈窑繇约耀肴腰舀药要谣轺遥邀钥铫陶鳐鹞|ye:业也冶叶咽喝噎墅夜射拽掖揶晔曳椰液烨爷耶腋谒邺野铘靥页|yi:一丿义乙也亦亿仡以仪伊佗佚佾依倚刈劓医印台叹呓咦咿嗌噎噫圪圯坨埸壹夕失夷奕姨姬宜尾屹峄崎嶷已巳异弈弋彝役忆怠怡怿悒意懿抑挹掎揖施旖易椅欹殪毅沂泄洫溢漪焉焱熙熠犄猗疑疙疫痍瘗癔益眙矣祎移绎缢羿翊翌翳翼肄胰臆舣艺艾苡荑薏蚁蛇蛾蜴衣衤袂裔议译诒诣谊贻轶迤迭逸遗邑酏钇铱镒镱颐饴驿黝黟|yin:众印吟听吲喑因圻垠垦堙壹夤姻寅尹币廴引殷氤沂洇淫湮烟狺瘾窨胤芩茚茵荫蚓言鄞铟银阴隐霪音饮龈|ying:哽嘤央婴媵嬴应影撄映景楹樱滢潆瀛瑛璎瘿盈硬缨罂膺英茔荥荧莹莺萤营萦蓥蝇赢迎逞郢颍颖鹦鹰|yo:哟唷|yong:佣俑勇咏喁墉壅容庸恿慵拥永泳涌用甬痈臃臾蕹蛹踊遇邕镛雍饔鳙|you:优佑侑卣又友右呦囿坳宥尢尤幼幽忧悠扰攸有柚油泅游牖犹猷由疣繇聱莜莠莸蚰蚴蝣蝤诱邮酉釉铀铕鱿黝鼬|yu:与予于亏伛余俞俣吁吾唷喁喻噢圄圉域奥妤妪娱宇寓尉屿峪崛嵛庾御愈愉愚懊或揄於昙昱栩梧榆欤欲毓毹汩浴淤渔渝澳煜煨熨燠狱狳玉王瑜瘀瘐盂禹禺窬窳竽粥纡羽聿肀育腧腴臾舁舆舒芋苑菀菸萸蓣蔚虞蜍蜮蝓衙裕觎誉语谀谕豫迂逾遇郁钰阈隅雨雩预饫馀驭鬻鱼鹆鹬龉|yuan:允元冤原员园圆圜垣垸塬媛宛怨愿捐掾援橼沅涓渊源爰猿瑗畹眢穿箢缘芫苑螈袁辕远阮院鸢鸳鼋|yue:乐刖哕块妁岳悦曰月栎樾瀹粤约蜕蠖越跃钥钺阅龠|yun:云允匀员均媪孕尹怨恽愠昀晕殒氲温熨狁筠纭耘芸蕴运郓郧酝陨韫韵|za:匝咂咋咱扎拶杂砸籴|zai:仔再哉在宰崽才栽灾甾载|zan:咱拶攒昝暂湔瓒簪糌赞趱錾|zang:奘戕脏臧葬藏赃驵|zao:凿唣噪早枣槽澡灶燥皂窖糟草藻蚤躁造遭|ze:仄侧则咋啧帻择措昃泽稷笮箦舴责赜迮|zei:贼|zen:僭怎谮|zeng:增憎曾甑综缯罾赠锃|zha:乍册吒咤哳喋喳怍扎插揸札柞查栅楂榨渣炸痄眨砟膪蚱诈轧铡闸馇齄|zhai:债宅寨择摘斋瘵砦祭窄翟豸|zhan:占展崭战搌斩旃栈毡沾湛盏瞻站粘绽蘸袒詹谵躔辗颤|zhang:丈仉仗嫜嶂帐幛张彰掌杖樟涨漳獐璋瘴章胀蟑账鄣长障|zhao:兆召啁嘲找招昭晁朝棹沼淖照爪着笊罩肇蚤诏赵钊|zhe:乇哲喆嘀堵折摺柘浙着磔者耷蔗蛰蜇螫褚褶谪赭辄辙这遮锗陬鹧|zhei:这|zhen:侦唇圳坫帧慎戡振斟朕枕桢椹榛浈溱珍甄畛疹真砧祯稹箴缜胗臻蓁诊贞赈趁轸针镇阵震鸩鼎|zheng:丁争峥帧征徵怔承拯挣政整正狰症睁瞠筝蒸证诤趟郑钲铮鲭|zhi:之伎侄值制卮只吱咫址埃埴夂峙帙帜彘徵志忮恃执抵指挚掷摭支旨昵智枝枳栀栉桎植止殖氏氐汁治滞炙痔痣直知砥祁祉祗秩积稚窒絷纸织置耆职肢胝脂膣至致芝芷蛭蜘觯识豸质贽趾跖踬踯轵轾郅酯陟雉骘鸷黹|zhong:中仲众冢夂忠忪盅种童终肿舯董蚣螽衷踵重钟锺|zhou:侏周咒啁啄喙妯宙州帚昼柚注洲皱碡祝籀粥纣绉肘育胄舟舳荮诌轴酎骤鬻|zhu:丶主之予伫住侏助嘱宁属庶拄斗术朱杼柱株楮槠橥泞注洙渚潴澍炷烛煮猪珠疰瘃瞩祝竹竺筑箸翥舳苎茁茱著蚰蛀蛛诛诸贮躅逐逗邾铢铸阻除驻麈|zhua:抓挝爪|zhuai:拽转|zhuan:专传啭巽撰沌湍砖篆赚转颛馔|zhuang:僮壮奘妆幢庄憧戆撞桩状艟装|zhui:坠垂惴椎槌缀缒致萑赘追锥隧隹骓|zhun:准屯淳盹窀肫胗谆|zhuo:倬卓啄拙捉掇擢斫桌棹浊浞涿濯灼焯琢禚箸缴茁著诼躅酌镯|zi:事仔兹吱呲咨姊姿子字孜孳嵫恣梓次淄渍滋滓甾疵眦秭笫籽粢紫缁耔自茈觜訾谘赀资趑辎锱髭鲻龇|zong:从偬宗总枞棕粽纵综腙踪鬃|zou:奏揍楱诹走邹鄹陬驺鲰|zu:俎卒啐嘁族淬祖租组菹诅足蹴镞阻|zuan:攥纂缵赚躜钻|zui:咀嘴堆摧最罪羧蕞觜醉|zun:尊撙樽蹲遵鳟|zuo:乍佐作做凿唑嘬坐左座怍挫撮昨柞琢砟祚笮胙迮酢醋阼';
  //#DATA-END

  /* ---------- 小工具 ---------- */
  var CJK = /[㐀-鿿]/;
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s　·•・.,，。！？!?、'’"“”\-–—_~～()（）\[\]【】《》<>&+*\/\\:;：；]/g, ''); }
  function hasCjk(s) { return CJK.test(s); }
  function onlyCjk(s) { return s.length > 0 && !/[A-Za-z0-9]/.test(s); }
  function onlyLatin(s) { return s.length > 0 && !CJK.test(s); }

  /* ---------- 拼音：声母 / 韵母 → 近似度 ---------- */
  var PY = null;                                       // 字 → [音节, …]
  function pyInit() {
    if (PY) return; PY = {};
    PYT.split('|').forEach(function (g) {
      var i = g.indexOf(':'); if (i < 0) return; var syl = g.slice(0, i), cs = g.slice(i + 1);
      for (var k = 0; k < cs.length; k++) { var c = cs[k]; (PY[c] || (PY[c] = [])).push(syl); }
    });
  }
  var INIT = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's'];
  var SYL = {};
  function parseSyl(s) {
    var r = SYL[s]; if (r) return r;
    var ini = '', fin = s, k;
    if (s.charAt(0) === 'y') { ini = ''; fin = s.slice(1); fin = /^[iuv]/.test(fin) ? (fin.charAt(0) === 'u' ? 'v' + fin.slice(1) : fin) : 'i' + fin; if (/^vn?$|^ve$|^van$/.test(fin) === false && fin === 'vn') fin = 'vn'; }
    else if (s.charAt(0) === 'w') { ini = ''; fin = s.slice(1); fin = fin.charAt(0) === 'u' ? fin : 'u' + fin; }
    else { for (k = 0; k < INIT.length; k++) if (s.indexOf(INIT[k]) === 0) { ini = INIT[k]; break; } fin = s.slice(ini.length); if (/^[jqx]$/.test(ini) && fin.charAt(0) === 'u') fin = 'v' + fin.slice(1); }
    if (fin === 'v' || fin === 'vn' || fin === 've' || fin === 'van') { /* ü 类 */ }
    var fi = ini === 'zh' ? 'z' : ini === 'ch' ? 'c' : ini === 'sh' ? 's' : ini;
    var ff = fin.replace(/^(.*)(ang|eng|ing|ong)$/, function (m, a, b) { return a + { ang: 'an', eng: 'en', ing: 'in', ong: 'en' }[b]; });
    ff = ff.replace(/^v/, 'u');                          // lü / lu 当成差不多
    r = SYL[s] = { raw: s, i: ini, f: fin, fi: fi, ff: ff, v: fin.charAt(fin.length - 1) };
    return r;
  }
  var NEARI = { nl: 1, ln: 1, fh: 1, hf: 1, rl: 1, lr: 1, rz: 1, zr: 1, jz: 1, zj: 1, qc: 1, cq: 1, xs: 1, sx: 1, kg: 1, gk: 1, td: 1, dt: 1, pb: 1, bp: 1, mn: 1, nm: 1 };
  function sylCost(a, b) {                              // a、b 是各自可能读法的数组：取最像的
    var best = 1;
    for (var x = 0; x < a.length; x++) for (var y = 0; y < b.length; y++) {
      var p = parseSyl(a[x]), q = parseSyl(b[y]), c;
      if (p.raw === q.raw) return 0;
      if (p.fi === q.fi && p.ff === q.ff) c = 0.15;
      else if (p.ff === q.ff && NEARI[p.fi + q.fi]) c = 0.3;
      else if (p.fi === q.fi && p.v === q.v) c = 0.5;
      else if (p.ff === q.ff) c = 0.65;
      else if (p.fi === q.fi) c = 0.8;
      else c = 1;
      if (c < best) best = c;
    }
    return best;
  }
  /* 字串 → 每个字的读法（没有拼音的字用它自己） */
  function pyOf(s) {
    pyInit(); var out = [];
    for (var i = 0; i < s.length; i++) { var c = s.charAt(i); if (CJK.test(c)) out.push(PY[c] || ['#' + c]); }
    return out;
  }
  function pyDist(a, b) {                               // 音节序列的编辑距离（换字按相近程度算，增删各算 1）
    var n = a.length, m = b.length, prev = [], cur, i, j;
    for (j = 0; j <= m; j++) prev[j] = j;
    for (i = 1; i <= n; i++) {
      cur = [i];
      for (j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sylCost(a[i - 1], b[j - 1]));
      prev = cur;
    }
    return prev[m];
  }
  function budget(n) { return n <= 2 ? 0.2 : n === 3 ? 0.5 : n === 4 ? 0.75 : 1.0; }

  /* ---------- 拉丁字母：简化发音再比 ---------- */
  function fold(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/th/g, 't').replace(/q/g, 'k').replace(/c(?!h)/g, 'k').replace(/z/g, 's').replace(/x/g, 'ks')
      .replace(/w/g, 'u').replace(/y/g, 'i').replace(/ee|ea/g, 'i').replace(/oo|ou|ow/g, 'u').replace(/(.)\1+/g, '$1');
  }
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return 99;
    var prev = [], cur, i, j; for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i]; var lo = i;
      for (j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); if (cur[j] < lo) lo = cur[j]; }
      if (lo > max) return 99; prev = cur;
    }
    return prev[b.length];
  }
  function latinAllow(n) { return n <= 5 ? 0 : n <= 9 ? 1 : 2; }

  /* ---------- 载入词库 ---------- */
  var A = null, KEY = null, SKEY = null, CJF = null, LAF = null, REGS = null;
  function mkForm(s, kind) { var k = norm(s); if (!k) return null; var c = hasCjk(s) && onlyCjk(k); return { s: s, k: k, kind: kind, cjk: c, py: c ? pyOf(k) : null, fo: c ? null : fold(k) }; }
  function init() {
    if (A) return; A = []; KEY = {}; SKEY = {}; CJF = []; LAF = []; REGS = {};
    var reg = '', lines = RAW.split('\n');
    for (var li = 0; li < lines.length; li++) {
      var ln = lines[li].trim(); if (!ln) continue;
      if (ln.charAt(0) === '#') { reg = ln.slice(1); continue; }
      var f = ln.split('|'); var main = (f[0] || '').trim(); if (!main) continue;
      var art = { n: main, reg: reg, forms: [], songs: [], sk: {}, i: A.length };
      var add = function (s, kind) { s = s.trim(); if (!s) return; var m = mkForm(s, kind); if (!m) return; if (art.forms.some(function (x) { return x.k === m.k; })) return; art.forms.push(m); if (!KEY[m.k]) KEY[m.k] = { a: art.i, form: m }; (m.cjk ? CJF : LAF).push({ a: art.i, form: m }); };
      add(main, 'main');
      (f[1] || '').split(',').forEach(function (s) { add(s, hasCjk(s) ? 'mis' : 'alias'); });   // 英文名 / 拼写：说出来就照搜；中文的昵称、译名：改成主名再搜
      (f[2] || '').split(',').forEach(function (s) { add(s, 'mis'); });
      (f[3] || '').split(',').forEach(function (s) {
        var p = s.split('~'), t = p[0].trim(); if (!t) return;
        var sg = { t: t, forms: [], a: art.i };
        p.forEach(function (x) { var m = mkForm(x, 'song'); if (m && !sg.forms.some(function (y) { return y.k === m.k; })) { sg.forms.push(m); art.sk[m.k] = sg; if (!SKEY[m.k]) SKEY[m.k] = sg; } });
        art.songs.push(sg);
      });
      A.push(art); (REGS[reg] || (REGS[reg] = [])).push(art.i);
    }
  }

  /* ---------- 存档：自学的纠正 / 不要改的 ---------- */
  var mem = {};
  var ST = {
    get: function (k, d) { try { if (typeof store !== 'undefined' && store && store.get) return store.get(k, d); } catch (e) {} return mem[k] === undefined ? d : mem[k]; },
    set: function (k, v) { try { if (typeof store !== 'undefined' && store && store.set) { store.set(k, v); return; } } catch (e) {} mem[k] = v; }
  };
  var FIX = null;
  function fx() { if (!FIX) { var o = ST.get('musicFix', null) || {}; FIX = { map: o.map || {}, ign: o.ign || {} }; } return FIX; }
  function fxSave() {
    var o = fx(), ks;
    ks = Object.keys(o.map); if (ks.length > 300) ks.slice(0, ks.length - 300).forEach(function (k) { delete o.map[k]; });
    ks = Object.keys(o.ign); if (ks.length > 300) ks.slice(0, ks.length - 300).forEach(function (k) { delete o.ign[k]; });
    ST.set('musicFix', { map: o.map, ign: o.ign });
  }

  /* ---------- 比对 ---------- */
  /* 一段字（歌手名那部分）→ 最像的歌手。返回 {a, cost, exact, form, kind} 或 null */
  function findArtist(seg, fuzzyOk) {
    init();
    var k = norm(seg); if (!k) return null;
    var F = fx();
    if (F.map[k]) { var nm = F.map[k], hit = KEY[norm(nm)]; return { a: hit ? hit.a : -1, cost: 0, exact: true, learned: true, out: nm, form: null }; }
    var e = KEY[k]; if (e) return { a: e.a, cost: 0, exact: true, form: e.form, out: e.form.kind === 'mis' ? A[e.a].n : null };
    if (!fuzzyOk || F.ign[k]) return null;
    var best = null, second = 99, cost, i, c;
    if (onlyCjk(k)) {
      var q = pyOf(k), n = q.length; if (n < 2 || n > 9) return null;
      for (i = 0; i < CJF.length; i++) {
        c = CJF[i]; var t = c.form.py; if (Math.abs(t.length - n) > 1 || t.length < 2) continue;
        cost = pyDist(q, t);
        if (!best || cost < best.cost) { if (best && best.a !== c.a) second = Math.min(second, best.cost); best = { a: c.a, cost: cost, form: c.form }; }
        else if (c.a !== best.a && cost < second) second = cost;
      }
      if (!best) return null;
      best.n = n; best.second = second; best.exact = false; best.out = A[best.a].n;
      return best;
    }
    if (onlyLatin(k)) {
      var fo = fold(k), L = fo.length, al = latinAllow(L); if (L < 6) return null;
      for (i = 0; i < LAF.length; i++) {
        c = LAF[i]; var d = lev(fo, c.form.fo, al); if (d > al) continue; cost = d * 0.5 + (d === 0 ? 0.1 : 0);
        if (!best || cost < best.cost) { if (best && best.a !== c.a) second = Math.min(second, best.cost); best = { a: c.a, cost: cost, form: c.form }; }
        else if (c.a !== best.a && cost < second) second = cost;
      }
      if (!best) return null;
      best.n = 3; best.second = second; best.exact = false; best.out = A[best.a].n; best.latin = true;
      return best;
    }
    return null;
  }
  /* 歌名那部分：先在这位歌手的歌里找，再全库精确找；fuzzyOk 才允许听错字 */
  function findSong(ai, seg, fuzzyOk) {
    init();
    var k = norm(seg); if (!k) return null;
    var art = ai >= 0 ? A[ai] : null, hit;
    if (art && (hit = art.sk[k])) return { t: hit.t, cost: 0, exact: true };
    if ((hit = SKEY[k])) return { t: hit.t, cost: 0, exact: true, other: true };
    if (!fuzzyOk || !art) return null;
    var best = null, i, j, cost;
    if (onlyCjk(k)) {
      var q = pyOf(k), n = q.length; if (n < 2) return null;
      for (i = 0; i < art.songs.length; i++) for (j = 0; j < art.songs[i].forms.length; j++) {
        var f = art.songs[i].forms[j]; if (!f.cjk || Math.abs(f.py.length - n) > 1) continue;
        cost = pyDist(q, f.py); if (!best || cost < best.cost) best = { t: art.songs[i].t, cost: cost, n: n };
      }
      return best && best.cost <= budget(best.n) ? (best.exact = false, best) : null;
    }
    if (onlyLatin(k)) {
      var fo = fold(k), L = fo.length, al = latinAllow(L);
      for (i = 0; i < art.songs.length; i++) for (j = 0; j < art.songs[i].forms.length; j++) {
        var g = art.songs[i].forms[j]; if (g.cjk) continue; var d = lev(fo, g.fo, al); if (d > al) continue;
        cost = d * 0.5 + (d === 0 ? 0.1 : 0); if (!best || cost < best.cost) best = { t: art.songs[i].t, cost: cost, n: 3 };
      }
      return best ? (best.exact = false, best) : null;
    }
    return null;
  }
  /* 没有歌手、只有歌名：听错字也要很有把握才改（至少 3 个字、全库只有一首像） */
  function findSongOnly(seg) {
    init();
    var k = norm(seg); if (!k || !onlyCjk(k)) return null;
    var q = pyOf(k), n = q.length; if (n < 3) return null;
    var best = null, second = 99, key, s, j, cost;
    for (key in SKEY) {
      s = SKEY[key]; for (j = 0; j < s.forms.length; j++) {
        var f = s.forms[j]; if (!f.cjk || Math.abs(f.py.length - n) > 1) continue;
        cost = pyDist(q, f.py);
        if (!best || cost < best.cost) { if (best && best.t !== s.t) second = Math.min(second, best.cost); best = { t: s.t, cost: cost, a: s.a }; }
        else if (s.t !== best.t && cost < second) second = cost;
      }
    }
    if (!best || best.cost > Math.min(0.35, budget(n)) || second - best.cost < 0.3) return null;
    return best;
  }

  /* ---------- 把「歌手 + 歌名」这一句拆开 ---------- */
  var GENERIC = /^(中文|华语|国语|粤语|英文|西洋|马来|马来语|马来文|经典|老歌|流行|轻松|劲歌|情歌|抒情|摇滚|嘻哈|最新|热门|好听|随便|随机|一些|一点|音乐|歌曲|歌|歌单|playlist|songs?|music|something|anything|random|lagu|muzik)+(的)?(歌曲|歌|音乐|歌单|songs?|music|lagu)?$/i;
  function tokenize(s) {
    var out = [], re = /[㐀-鿿]|[A-Za-z0-9]+(?:[.'’][A-Za-z0-9]+)*/g, m;
    while ((m = re.exec(s))) out.push({ t: m[0], s: m.index, e: m.index + m[0].length });
    return out;
  }
  var LEAD = /^(?:返一首|返首|一首|那首|嗰首|这首|首|the song|a song|some|song|songs|lagu|歌曲|音乐)\s*(?=\S)/i;
  var JOIN = /^(?:的|嘅|之|那首|嗰首|这首|一首|返首|首|by|from|-|–|—)\s*/i;
  var TAIL = /\s*(?:的歌曲|的歌|歌曲|这首歌|那首歌|嗰首歌|首歌|这首|那首|嗰首|吧|啦|嘛|喔|哦|啊|呀|lah|leh|lor|ah|please|thanks|boleh tak|boleh|ya)$/i;
  function cleanEdge(s, left) {
    s = String(s || '').trim(); var p;
    for (var k = 0; k < 4; k++) {
      p = s; s = left ? s.replace(JOIN, '') : s.replace(/\s*(?:的|嘅|by)\s*$/i, ''); s = s.trim(); if (s === p) break;
    }
    return s;
  }
  function clean(q) {
    var s = String(q == null ? '' : q).replace(/[，。！？、!?]+/g, ' ').replace(/\s+/g, ' ').trim(), p;
    for (var k = 0; k < 4; k++) { p = s; s = s.replace(LEAD, ''); if (s.length > 3) s = s.replace(TAIL, ''); s = s.trim(); if (s === p) break; }
    return s;
  }
  function span(s, T, i, j) { return i >= j ? '' : s.slice(T[i].s, T[j - 1].e); }

  /* 主函数：q = 「周杰伦的稻香」「邓子琪 光年志外」「Taylor Swift 那首 Love Story」这类。
     返回 null = 不用动；否则 {q 新写法, fixed 名字有没有被纠正, names 显示用「歌手 · 歌名」, seg 听到的歌手那段（还原 / 自学用）} */
  function fixQuery(q0) {
    init();
    var s = clean(q0); if (!s || s.length > 60) return null;
    var F = fx(), sk = norm(s);
    if (F.ign[sk]) return null;
    if (F.map[sk]) { var wh = F.map[sk]; return { q: wh, fixed: true, names: wh, seg: s, whole: true }; }
    if (GENERIC.test(sk) || GENERIC.test(s)) return null;
    if (KEY[sk] && KEY[sk].form.kind !== 'mis') return null;     // 整句就是词库里的歌手名：不动（听错写法 / 昵称 / 译名才改回主名）
    var T = tokenize(s), n = T.length; if (!n || n > 14) return null;
    var cands = [], i;
    function consider(artSeg, songSeg, order, sepOk) {
      var ak = norm(artSeg), fz = onlyCjk(ak) || onlyLatin(ak);
      var art = findArtist(artSeg, fz); if (!art) return;
      var sp = cleanEdge(songSeg, true), song = sp ? findSong(art.a, sp, !art.learned) : null;
      if (order === 'b' && !song && !sepOk) return;               // 歌名在前的说法：歌名对不上、中间也没有空格 / by，不算
      if (!art.exact) {                                          // 歌手是猜出来的：要够准、没有别的歌手同样像、或者歌名对得上
        var bud = budget(art.latin ? 8 : art.n), supported = !!(song && !song.other && (song.exact || song.cost <= 0.5));
        if (art.cost > bud * (supported ? 1.5 : 1)) return;
        if (art.second - art.cost < (supported ? 0.15 : 0.3)) return;
        if (art.cost > 0.45 && !supported) return;
      }
      var artOut = art.exact ? (art.out || cleanEdge(artSeg, false)) : art.out;
      var songOut = song ? song.t : sp;
      var artChanged = !art.exact || !!art.learned || !!(art.form && art.form.kind === 'mis' && art.exact);
      var songChanged = !!(song && norm(song.t) !== norm(sp));
      var score = (art.exact ? 10 : 5 - art.cost) + (song ? (song.exact ? 3 : 2 - song.cost) : 0) + 0.1 * Math.min(6, ak.length);
      cands.push({ score: score, artOut: artOut, songOut: songOut, artSeg: artSeg, artChanged: artChanged, songChanged: songChanged, a: art.a });
    }
    for (i = 1; i <= n; i++) { if (i === n) consider(span(s, T, 0, n), '', 'a', true); else consider(span(s, T, 0, i), span(s, T, i, n), 'a', true); }                  // 歌手在前：周杰伦的稻香
    for (i = 1; i < n; i++) { var left = span(s, T, 0, i); consider(span(s, T, i, n), left.replace(/\s*(?:by|的|嘅)$/i, ''), 'b', T[i].s > T[i - 1].e || /(?:by|的|嘅)$/i.test(left)); }   // 歌名在前：稻香 周杰伦
    if (!cands.length) {
      if (SKEY[sk]) return null;
      var so = findSongOnly(s); if (!so) return null;
      return { q: so.t, fixed: true, names: so.t, seg: s, songOnly: true };
    }
    cands.sort(function (x, y) { return y.score - x.score; });
    var c = cands[0], out = (c.songOut ? c.artOut + ' ' + c.songOut : c.artOut).replace(/\s+/g, ' ').trim(), fixed = c.artChanged || c.songChanged;
    if (!fixed && out === s) return null;
    return { q: out, fixed: fixed, names: c.songOut ? c.artOut + ' · ' + c.songOut : c.artOut, seg: c.artSeg, artist: c.a >= 0 ? A[c.a].n : c.artOut };
  }

  /* 整句话（带「播放 / 我想听 / play」）：只改歌手 / 歌名那段，前面的动词不动 */
  var VERB = /^\s*((?:请|帮我|麻烦|给我)*\s*(?:播放|放返?|播|我想听|我要听|想听|来一首|来首|点播|点歌|听|play|put on|listen to|i want to listen to|pasang|mainkan|nak dengar|saya nak dengar)\s*(?:返一首|返首|一首|首|下|一下)?\s*)(.+)$/i;
  function fix(text) {
    var m = VERB.exec(String(text || '')); if (!m) return null;
    var r = fixQuery(m[2]); if (!r) return null;
    r.text = m[1].replace(/\s+$/, '') + ' ' + r.q; return r;
  }

  /* ---------- 还原 / 自学 ---------- */
  function reject(seg, whole) {
    var F = fx(); [seg, whole, clean(whole)].forEach(function (x) { var k = norm(x); if (k) { F.ign[k] = 1; delete F.map[k]; } }); fxSave();
  }
  function learn(seg, name) {
    var k = norm(seg); if (!k || !name) return; var F = fx(); F.map[k] = String(name); delete F.ign[k]; fxSave();
  }
  /* 用户选了正确的歌手 name：在听到的那句 q 里找出对应的那一段（长度最像的开头），存起来；返回 {seg, rest} */
  function learnFrom(q0, name) {
    init(); var s = clean(q0) || String(q0 || '').trim(), T = tokenize(s), best = null, nk = norm(name), nlen = onlyCjk(nk) ? nk.length : T.length, i;
    for (i = 1; i <= T.length; i++) {
      var seg = span(s, T, 0, i), k = norm(seg), cost;
      if (onlyCjk(k) && onlyCjk(nk)) cost = pyDist(pyOf(k), pyOf(nk)) + Math.abs(k.length - nk.length) * 0.1;
      else if (onlyLatin(k) && onlyLatin(nk)) cost = lev(fold(k), fold(nk), 99) * 0.5 + Math.abs(i - nlen) * 0.1;
      else cost = 3;
      if (!best || cost < best.cost) best = { cost: cost, seg: seg, i: i };
    }
    var seg0 = best && best.cost <= 1.6 ? best.seg : s, rest = best && best.cost <= 1.6 ? cleanEdge(span(s, T, best.i, T.length), true) : '';
    if (seg0 === s) {                                     // 名字对不上读音：靠「这位歌手的歌名」或空格把歌名那段切出来，免得整句都被学成歌手
      var ai = -1, ks, sn = norm(s), cut = '', m;
      for (i = 0; i < A.length; i++) if (A[i].n === name) { ai = i; break; }
      if (ai >= 0) { ks = Object.keys(A[ai].sk); for (i = 0; i < ks.length; i++) if (ks[i].length >= 2 && ks[i].length < sn.length && sn.slice(-ks[i].length) === ks[i] && ks[i].length > cut.length) cut = ks[i]; }
      if (cut) { for (m = s.length - 1; m > 0; m--) if (norm(s.slice(m)) === cut) break; var sg = cleanEdge(s.slice(0, m), false).trim(); if (m > 0 && sg) { seg0 = sg; rest = s.slice(m).trim(); } }
      else if (/\s/.test(s) && T.length > 1) { var j0 = s.search(/\s/); seg0 = s.slice(0, j0); rest = cleanEdge(s.slice(j0).trim(), true); }
    }
    learn(seg0, name);
    return { seg: seg0, rest: rest };
  }
  function forgetAll() { FIX = { map: {}, ign: {} }; fxSave(); }

  /* ---------- 给「我说的其实是…」找歌手：打字找（名字 / 别名 / 拼音近似） ---------- */
  function find(text, nMax) {
    init(); var k = norm(text), out = [], seen = {}, i, j; nMax = nMax || 8; if (!k) return out;
    function push(a, sc) { if (seen[a] !== undefined) { if (sc < out[seen[a]].sc) out[seen[a]].sc = sc; return; } seen[a] = out.length; out.push({ a: a, sc: sc }); }
    for (i = 0; i < A.length; i++) for (j = 0; j < A[i].forms.length; j++) { var fk = A[i].forms[j].k; if (fk === k) push(i, 0); else if (fk.indexOf(k) === 0) push(i, 1); else if (k.length >= 2 && fk.indexOf(k) >= 0) push(i, 2); }
    if (onlyCjk(k) && k.length >= 2) {
      var q = pyOf(k);
      for (i = 0; i < CJF.length; i++) { var t = CJF[i].form.py; if (Math.abs(t.length - q.length) > 1) continue; var c = pyDist(q, t); if (c <= budget(q.length) + 0.3) push(CJF[i].a, 3 + c); }
    } else if (onlyLatin(k) && k.length >= 3) {
      var fo = fold(k), al = Math.max(1, latinAllow(fo.length));
      for (i = 0; i < LAF.length; i++) { if (lev(fo, LAF[i].form.fo, al) <= al) push(LAF[i].a, 3.5); }
    }
    out.sort(function (a, b) { return a.sc - b.sc || a.a - b.a; });
    return out.slice(0, nMax).map(function (x) { var ar = A[x.a]; return { name: ar.n, en: ar.forms.filter(function (f) { return f.kind === 'alias' && !f.cjk; }).map(function (f) { return f.s; })[0] || '' }; });
  }

  /* ---------- 语音识别偏向词：各地区最热门的歌星主名 + 自学过的名字（+ 额外：歌单名）≤ 300 ---------- */
  function bias(extra) {
    init(); var out = [], seen = {}, plan = { hk: 40, tw: 40, my: 45, cn: 50, en: 40 };
    function add(s) { s = String(s || '').trim(); if (!s || s.length > 40 || seen[s]) return; seen[s] = 1; out.push(s); }
    (extra || []).slice(0, 30).forEach(add);
    var F = fx(); Object.keys(F.map).map(function (k) { return F.map[k]; }).slice(-40).forEach(add);
    Object.keys(plan).forEach(function (r) { (REGS[r] || []).slice(0, plan[r]).forEach(function (i) { add(A[i].n); }); });
    return out.slice(0, 300);
  }

  root.VoiceMusic = {
    fixQuery: fixQuery, fix: fix, reject: reject, learn: learn, learnFrom: learnFrom, forgetAll: forgetAll, find: find, bias: bias,
    norm: norm, clean: clean, pyOf: function (s) { return pyOf(norm(s)); }, pyDist: pyDist, init: init,
    stats: function () { init(); var n = 0; A.forEach(function (a) { n += a.songs.length; }); return { artists: A.length, songs: n, regions: Object.keys(REGS).map(function (r) { return r + ':' + REGS[r].length; }).join(' ') }; },
    artists: function () { init(); return A; },
    useStore: function (s) { ST = { get: function (k, d) { return s.get(k, d); }, set: function (k, v) { s.set(k, v); } }; FIX = null; },
    _reload: function () { FIX = null; }
  };
})(typeof window !== 'undefined' ? window : this);
