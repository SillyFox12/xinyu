import {primers,questIds,type Character} from '../data/characters';
import {tokens,type Progress} from './gameEngine';
import {naturalMandarin,tones,type GrammarCorrection,type ChatTurnResponse,type Hint} from './chat';

const vocabulary:Record<string,[string,string,string]>={
 coffee:['咖啡','kāfēi','Use 一杯 for a cup of coffee.'],tea:['茶','chá','Try 喝茶 for drinking tea.'],milk:['牛奶','niúnǎi','Add 一杯 for a glass.'],
 water:['水','shuǐ','Use 喝 for drinking.'],latte:['拿铁','nátiě','Order one with 一杯拿铁.'],cake:['蛋糕','dàngāo','A slice is 一块蛋糕.'],
 rice:['米饭','mǐfàn','Cooked rice is 米饭.'],noodles:['面条','miàntiáo','A bowl is 一碗.'],food:['食物','shíwù','For something to eat, try 吃的.'],
 art:['艺术','yìshù','A general term for the arts.'],music:['音乐','yīnyuè','Use 听音乐 for listening to music.'],guitar:['吉他','jítā','Use 弹吉他 for playing guitar.'],
 dance:['跳舞','tiàowǔ','Use 跳舞 for the activity.'],dancing:['跳舞','tiàowǔ','An activity can follow 喜欢.'],running:['跑步','pǎobù','Try 去跑步 for going for a run.'],
 hello:['你好','nǐ hǎo','A simple greeting.'],hi:['你好','nǐ hǎo','A friendly greeting.'],like:['喜欢','xǐhuān','Follow 喜欢 with a noun or activity.'],love:['爱','ài','Stronger than 喜欢.'],
 today:['今天','jīntiān','Time words often precede the verb.'],weekend:['周末','zhōumò','Use 这个周末 for this weekend.'],weather:['天气','tiānqì','Ask 天气怎么样？'],
 rain:['雨','yǔ','Use 下雨 for raining.'],beautiful:['漂亮','piàoliang','Use 很漂亮 for a description.'],happy:['开心','kāixīn','Try 我很开心.'],
 school:['学校','xuéxiào','Use 在学校 for at school.'],physics:['物理','wùlǐ','Use 学物理 for studying physics.'],student:['学生','xuésheng','Use 是 before a role.'],
 name:['名字','míngzi','Ask 你叫什么名字？'],friend:['朋友','péngyou','A good friend is 好朋友.'],book:['书','shū','Use 一本 for one book.'],
 drink:['喝','hē','Place it before a beverage.'],want:['想要','xiǎng yào','Use 想要 before a thing.'],thanks:['谢谢','xièxie','A short thank-you.'],
};
const readings:Record<string,string>={'弹':'tán','学':'xué','听':'tīng','爱好':'àihào','看':'kàn','读':'dú','最':'zuì','我':'wǒ','你':'nǐ','喜欢':'xǐhuān','很':'hěn','想要':'xiǎng yào','想':'xiǎng','喝':'hē','吃':'chī','要':'yào','也':'yě','一杯':'yì bēi','吗':'ma','呢':'ne','的':'de','今天':'jīntiān','是':'shì','好':'hǎo','有':'yǒu','这里':'zhèlǐ','。':'.','？':'?','！':'!','，':','};
for(const [h,p] of Object.values(vocabulary))readings[h]=p;
function reading(text:string){
 const parts:string[]=[];
 const keys=Object.keys(readings).sort((a,b)=>b.length-a.length);
 while(text){
  const key=keys.find(k=>text.startsWith(k));
  if(!key)return null;
  parts.push(readings[key]);
  text=text.slice(key.length);
 }
 return parts.join(' ').replace(/ ([.,?!])/g,'$1').replace(/^./,c=>c.toUpperCase());
}
export function suggestions(p:Progress,c:Character):Hint[]{
 const base=primers[p.stage-1];
 const order=base.map((_,i)=>i).sort((a,b)=>Number(p.quests.includes(questIds[a]))-Number(p.quests.includes(questIds[b])));
 const first=p.stage===1?order.filter(i=>i<5):order;
 if(p.stage>1){
  const shift=Math.floor(p.affection/6)%first.length;
  first.push(...first.splice(0,shift));
 }
 return tones.map((tone,i)=>{
  let [hanzi,pinyin,english]=base[first[i]];
  if(p.stage===1&&first[i]===1){
   if(c.id==='su')[hanzi,pinyin,english]=['我喜欢跳舞。','Wǒ xǐhuān tiàowǔ.','I like dancing.'];
   if(c.id==='ye')[hanzi,pinyin,english]=['我喜欢听音乐。','Wǒ xǐhuān tīng yīnyuè.','I like listening to music.'];
  }
  return {hanzi,pinyin,english,tone};
 });
}
type Line=readonly [string,string,string];
const responses:Line[]=[
 ['认识你很高兴！你平时喜欢做什么？','Rènshi nǐ hěn gāoxìng! Nǐ píngshí xǐhuān zuò shénme?','Nice to meet you! What do you like to do?'],
 ['听起来不错！周末要不要一起去？','Tīng qǐlái búcuò! Zhōumò yào bu yào yìqǐ qù?','Sounds good! Want to go together this weekend?'],
 ['周六下午怎么样？','Zhōuliù xiàwǔ zěnmeyàng?','How about Saturday afternoon?'],
 ['我也喜欢这里。你常来吗？','Wǒ yě xǐhuān zhèlǐ. Nǐ cháng lái ma?','I like it here too. Do you come often?'],
 ['真的呀！那你呢？','Zhēn de ya! Nà nǐ ne?','Really! How about you?'],
 ['你这么说，我都有点儿脸红了。','Nǐ zhème shuō, wǒ dōu yǒudiǎnr liǎnhóng le.','You’re making me blush.'],
 ['再陪我一会儿，好吗？','Zài péi wǒ yíhuìr, hǎo ma?','Stay with me a little longer, okay?'],
 ['别这么着急嘛，我们还不太熟呢！','Bié zhème zháojí ma, wǒmen hái bú tài shú ne!','Slow down, we’re still getting to know each other!']
];
const chemistry:Line[]=[
 ['那我可要当真了！你周末有空吗？','Nà wǒ kě yào dàngzhēn le! Nǐ zhōumò yǒu kòng ma?','I might take you seriously! Are you free this weekend?'],
 ['猜猜我今天为什么这么开心。','Cāicai wǒ jīntiān wèishénme zhème kāixīn.','Guess why I’m so happy today.'],
 ['你也会紧张呀？我还以为只有我呢。','Nǐ yě huì jǐnzhāng ya? Wǒ hái yǐwéi zhǐ yǒu wǒ ne.','You get nervous too? I thought it was just me.'],
 responses[5]
];
const late:Line[]=[
 ['好啊。我们去河边走走吧。','Hǎo a. Wǒmen qù hébiān zǒuzou ba.','Sure. Let’s take a walk by the river.'],
 ['我也想你了。想听一首歌吗？','Wǒ yě xiǎng nǐ le. Xiǎng tīng yì shǒu gē ma?','I missed you too. Want to hear a song?'],
 ['有你在，我就不想回家了。','Yǒu nǐ zài, wǒ jiù bù xiǎng huí jiā le.','With you here, I don’t feel like going home.'],
 responses[6]
];
function everyday(c:Character,source:string,topic:number):Line{
 if(/你觉得我怎么样|说实话/.test(source))return ['说实话，我觉得你很有意思。','Shuō shíhuà, wǒ juéde nǐ hěn yǒu yìsi.','Honestly, I think you’re really interesting.'];
 if(/名字|你叫/.test(source))return ['我叫'+c.hanzi+'。你呢？','Wǒ jiào '+({lin:'Lín Xiǎoyǔ',su:'Sū Fēi',ye:'Yè Lán'})[c.id]+'. Nǐ ne?','My name is '+c.name+'. And you?'];
 if(c.id==='lin'&&/咖啡|茶|拿铁|牛奶/.test(source))return ['好的！你想吃点儿蛋糕吗？','Hǎo de! Nǐ xiǎng chī diǎnr dàngāo ma?','Sure! Would you like some cake?'];
 if(c.id==='su'&&/跳舞|跑步/.test(source))return ['太好了！你每天都练习吗？','Tài hǎo le! Nǐ měitiān dōu liànxí ma?','Great! Do you practice every day?'];
 if(/吉他|音乐/.test(source))return ['我也喜欢音乐。你会弹吉他吗？','Wǒ yě xǐhuān yīnyuè. Nǐ huì tán jítā ma?','I like music too. Do you play guitar?'];
 if(topic>=0)return responses[topic];
 return ['嗯，你能再说一点吗？','Ǹg, nǐ néng zài shuō yìdiǎn ma?','Could you tell me a little more?'];
}
// Practice mode recognizes a small set of unambiguous examples locally.
const drills:Record<string,Omit<GrammarCorrection,'has_error'|'user_original'>> = {
 '我喜欢喝咖啡很':{
  corrected_hanzi:'我很喜欢喝咖啡',corrected_pinyin:'Wǒ hěn xǐhuān hē kāfēi.',error_type:'word_order',
  short_explanation:'Place 很 before 喜欢 to express how much you like something.'
 },
 '我喝一杯蛋糕':{
  corrected_hanzi:'我吃一块蛋糕',corrected_pinyin:'Wǒ chī yí kuài dàngāo.',error_type:'word_choice',
  short_explanation:'Use 吃 for eating cake and 一块 for a slice.'
 },
 '我有一个书':{
  corrected_hanzi:'我有一本书',corrected_pinyin:'Wǒ yǒu yì běn shū.',error_type:'measure_word',
  short_explanation:'Use 本 to count books.'
 },
 '你喜欢不喜欢喝茶吗':{
  corrected_hanzi:'你喜欢不喜欢喝茶？',corrected_pinyin:'Nǐ xǐhuān bu xǐhuān hē chá?',error_type:'grammar_particle',
  short_explanation:'喜欢不喜欢 already forms a yes-or-no question, so leave off 吗.'
 }
};
export function practiceDefinition(hanzi:string,sentence:string,pinyin:string,english:string){
 const phrases:Record<string,[string,string,string]>={
  '说实话':['shuō shíhuà','to be honest','Use this before a candid opinion.'],
  '实话':['shíhuà','the truth','Often follows 说 when speaking frankly.'],
  '我觉得':['wǒ juéde','I think','Introduce your own impression or opinion.'],
  '觉得':['juéde','to feel or think','Follow with a comment or impression.'],
  '很有意思':['hěn yǒu yìsi','really interesting','Describe someone or something that holds your attention.'],
  '有意思':['yǒu yìsi','interesting','Here it describes a person you find engaging.'],
  '意思':['yìsi','meaning','In 有意思, the whole expression means interesting.'],
  '你想喝点什么':['nǐ xiǎng hē diǎn shénme','What would you like to drink?','Use this to offer someone a drink.'],
  '喝点什么':['hē diǎn shénme','something to drink','An informal way to ask what someone would like to drink.'],
  '我叫小雨':['wǒ jiào Xiǎoyǔ','I’m Xiaoyu','Use 我叫 with a name to introduce yourself.'],
  '我叫':['wǒ jiào','my name is','Follow this phrase with your name.'],
  '喜欢跳舞':['xǐhuān tiàowǔ','enjoy dancing','Put an activity after 喜欢.'],
  '这么晚':['zhème wǎn','this late','Emphasizes the late hour.'],
  '还没睡':['hái méi shuì','still awake','Use 还没 to say something has not happened yet.']
 };
 if(Object.hasOwn(phrases,hanzi)){
  const [reading,meaning,note]=phrases[hanzi];
  return {hanzi,pinyin:reading,english_meaning:meaning,usage_note:note};
 }
 const item=Object.entries(vocabulary).find(([,v])=>v[0]===hanzi);
 if(item)return {hanzi,pinyin:item[1][1],english_meaning:item[0],usage_note:item[1][2]};
 if(sentence.replace(/^[。！？，、\s]+|[。！？，、\s]+$/gu,'')===hanzi)
  return {hanzi,pinyin,english_meaning:english,usage_note:'A complete line from this conversation.'};
}

export function practice(text:string,c:Character,p:Progress):ChatTurnResponse{
 const english=[...new Set(tokens(text))];
 for(const key of english)if(!Object.hasOwn(vocabulary,key))throw Error('Practice mode doesn’t know “'+key+'”. Try coffee, tea, guitar, music or a Chinese hint.');
 const source=text.replace(/[A-Za-z]+/g,s=>vocabulary[s.toLowerCase()][0]).replace(/\s/g,'').replace(/\?/g,'？').replace(/!+/g,'！').replace(/\./g,'。');
 const drill = drills[source.replace(/[。！？，、\s]/g,'')];
 const rush=p.stage===1&&/亲我|吻|爱你|约会|宝贝|性感|上床/.test(source);
 const checks=[/叫|名字|哪里人|来自|学生|工作|我在|我是|我学/,/喜欢|想要|想喝|爱|觉得|开心|有点|跳舞/,/周末|一起|几点|时候|明天|有空|每天/,/这里|天气|下雨|窗|漂亮|好看|好热|好冷/,/真的吗|对了|其实|为什么|^那|原来|不过/];
 const completed_micro_quests=rush||p.stage!==1?[]:questIds.filter((_,i)=>checks[i].test(source));
 const topic=questIds.indexOf(completed_micro_quests[0]);
 const [character_reply_hanzi,character_reply_pinyin,english_translation]=rush?responses[7]:p.stage===3?late[Math.floor(p.affection/9)%4]:p.stage===2?chemistry[Math.floor(p.affection/9)%4]:everyday(c,source,topic);
 return {character_reply_hanzi,character_reply_pinyin,english_translation,completed_micro_quests,
  grammar_correction:drill ? {...drill,has_error:true,user_original:text} : naturalMandarin(text),
  emotion_state:rush?'annoyed':p.stage===3?'flirty':p.stage===2?'blushing':c.id==='su'?'teasing':'happy',
  affection_delta:rush?-3:topic>=0||p.stage>1?6:2,
  reply_hints:suggestions({...p,quests:[...p.quests,...completed_micro_quests]},c),
  newly_learned_words:english.map(key=>{
   const [hanzi,pinyin,context_note]=vocabulary[key];
   const full=reading(source);
   return {english:key,hanzi,pinyin,context_note,source_sentence_hanzi:full?source:hanzi,source_sentence_pinyin:full||pinyin};
  })};
}
