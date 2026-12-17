export const characters = [
 {id:'lin',name:'Lin Xiaoyu',hanzi:'林小雨',role:'Art student & barista',level:'Beginner',hsk:'HSK 1–2',max_english_words:3,voice:'zh-CN-XiaoxiaoNeural',
  scene:'Raindrop Café',topics:['Coffee','Food','Art','Weather','Routines','Compliments'],
  persona:'Warm, patient, encouraging. Very short, clear sentences with beginner vocabulary.',
  greeting:['你好！我叫小雨。你想喝点什么？','Nǐ hǎo! Wǒ jiào Xiǎoyǔ. Nǐ xiǎng hē diǎn shénme?', 'Hi! I’m Xiaoyu. What would you like to drink?']},
 {id:'su',name:'Su Fei',hanzi:'苏菲',role:'Fitness & dance coach',level:'Lower intermediate',hsk:'HSK 2–3',max_english_words:2,voice:'zh-CN-XiaoyiNeural',
  scene:'Rehearsal Studio',topics:['Fitness','Movement','Body parts','Clothing','Energy','Teasing'],
  persona:'Energetic and direct. Use action verbs, expressive reactions and playful challenges.',
  greeting:['嗨，我是苏菲！你也喜欢跳舞吗？','Hāi, wǒ shì Sū Fēi! Nǐ yě xǐhuān tiàowǔ ma?', 'Hi, I’m Su Fei! Do you like dancing too?']},
 {id:'ye',name:'Ye Lan',hanzi:'夜阑',role:'Late-night bartender',level:'Intermediate',hsk:'HSK 3–4',max_english_words:1,voice:'zh-TW-HsiaoYuNeural',
  scene:'Midnight Lounge',topics:['Drinks','Nightlife','Music','Slang','Romance'],
  persona:'Witty and mysterious, a little sarcastic. Use Taiwanese Mandarin expressions in simplified Chinese. Hard to impress but reward clever responses.',
  greeting:['这么晚还没睡？你想听什么歌？','Zhème wǎn hái méi shuì? Nǐ xiǎng tīng shénme gē?', 'Still up this late? What song would you like to hear?']}
] as const;
export type Character = typeof characters[number];
export type Id = Character['id'];
export const questIds = ['identity_anchoring','preferences_feelings','time_planning','environment_now','discourse_glue'] as const;
export type Quest = typeof questIds[number];
export const quests = ['Introduce yourself','Share a preference','Make plans','Notice your surroundings','React or connect'];
export const domains = ['Ask or share name, origin, work or studies','Discuss likes, wants or feelings','Discuss plans, routines or invitations','Observe surroundings, weather or objects','Use a natural reaction or connector'];
export const stages = ['First encounters','Building chemistry','After hours'];
export const milestones = [25,50,75,100];
export type Phrase = [string,string,string,string];
export const primers: Phrase[][] = [
 [
 ['你叫什么名字？','Nǐ jiào shénme míngzi?','What’s your name?','叫什么|我叫|你叫|哪里人'],
 ['我喜欢喝茶。','Wǒ xǐhuān hē chá.','I like drinking tea.','我喜欢'],
 ['周末有空吗？','Zhōumò yǒu kòng ma?','Are you free this weekend?','周末|有空吗'],
 ['这里真漂亮！','Zhèlǐ zhēn piàoliang!','It’s beautiful here!','这里真|这里很'],
 ['真的吗？','Zhēn de ma?','Really?','真的吗'],
 ['对了，你呢？','Duì le, nǐ ne?','By the way, how about you?','对了']
 ],[
 ['你真会说话。','Nǐ zhēn huì shuōhuà.','You’re quite the charmer.','真会说话'],
 ['你笑起来真好看。','Nǐ xiào qǐlái zhēn hǎokàn.','You have a lovely smile.','笑起来'],
 ['要不要一起去？','Yào bu yào yìqǐ qù?','Want to go together?','要不要一起'],
 ['我有点儿紧张。','Wǒ yǒudiǎnr jǐnzhāng.','I’m a little nervous.','有点儿'],
 ['开玩笑的！','Kāi wánxiào de!','Just kidding!','开玩笑']
 ],[
 ['我想你了。','Wǒ xiǎng nǐ le.','I’ve missed you.','想你了'],
 ['再陪我一会儿吧。','Zài péi wǒ yíhuìr ba.','Stay with me a little longer.','陪我'],
 ['可以牵你的手吗？','Kěyǐ qiān nǐ de shǒu ma?','May I hold your hand?','牵你的手'],
 ['今晚的月色真美。','Jīnwǎn de yuèsè zhēn měi.','The moonlight is beautiful tonight.','今晚的'],
 ['我舍不得走。','Wǒ shěbude zǒu.','I don’t want to leave.','舍不得']
 ]
];
