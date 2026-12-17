export const capture = {
 english:"coffee", hanzi:"咖啡", pinyin:"kāfēi", context_note:"Use 喝 with drinks.",
 source_sentence_hanzi:"我喜欢喝咖啡。", source_sentence_pinyin:"Wǒ xǐhuān hē kāfēi."
};
export const word = {...capture,id:"coffee", character_name:"Lin Xiaoyu", learned_at:"2026-12-14", mandarin_usage_count:0, exported_to_anki:false};
export const correction = {
  has_error:true, user_original:'我喜欢喝咖啡很', corrected_hanzi:'我很喜欢喝咖啡',
  corrected_pinyin:'Wǒ hěn xǐhuān hē kāfēi.', error_type:'word_order',
  short_explanation:'Place 很 before 喜欢 to express how much you like something.'
} as const;
export const reply = {
 newly_learned_words:[capture], completed_micro_quests:["preferences_feelings"],
 character_reply_hanzi:"你喜欢喝什么咖啡？",character_reply_pinyin:"Nǐ xǐhuān hē shénme kāfēi?",
 english_translation:"What coffee do you like?",grammar_correction:{has_error:false,user_original:'我喜欢喝coffee。',corrected_hanzi:'',corrected_pinyin:'',error_type:'none',short_explanation:''},
 affection_delta:6,emotion_state:"happy",
 reply_hints:["Sweet","Playful","Bold"].map((tone,i)=>({tone,hanzi:["我叫小林。","这里真好看。","周末一起去吗？"][i],pinyin:["Wǒ jiào Xiǎolín.","Zhèlǐ zhēn hǎokàn.","Zhōumò yìqǐ qù ma?"][i],english:["I'm Lin.","It's nice here.","Go this weekend?"][i]}))
};
