import {expect,test} from 'vitest';
import {analytics,day,event,exchange,five,landing,midnight,physics,player,report,start,three,uuid,visit}
  from './onlineAlpha4AnalyticsHarness';

// All times are UTC milliseconds. These are synthetic, consenting new players
// unless explicitly excluded. Hypothesis thresholds are not release gates.
const submit = (who:typeof three,at:number,mode='ai')=>
  ({...event(who,'submit',at),mode,turnId:crypto.randomUUID()});
const enter = (who:typeof three)=>[visit(who),start(who)];
const turns = (who:typeof three,n:number)=>Array.from({length:n},(_,i)=>exchange(who,landing+2000+i*1000));
const later = (who:typeof three)=>({...who,sessionId:crypto.randomUUID()});
const anotherThree = player(3,3), anotherFive = player(4,5);

test('[TRY-03] emit consented trial milestones, distinguish registration intent from wanting to continue',()=>{
  const journey = [...enter(three),submit(three,landing+1500),...turns(three,3),
    event(three,'register_intent',landing+6000),event(three,'continue_intent',landing+7000)];
  expect(analytics(false,journey).events).toEqual([]);
  expect(analytics(true,[...journey,...journey]).events).toEqual(journey);
  expect(report([...journey,...journey,...enter(five)])).toMatchObject({
    arms:{3:{starters:1,registerIntent:1,continueIntent:1},5:{starters:1,registerIntent:0,continueIntent:0}}
  });
});

test('[EXP-01] latency uses the first displayed valid AI reply, separating abandonment and failure',()=>{
  const times = [8000,12000,23000,64000,64000];
  const events = times.flatMap((ms,i)=>{
    const who = player(10+i,5);
    return [...enter(who),submit(who,landing+2000),exchange(who,landing+3000,'practice'),
      {...exchange(who,landing+4000),displayed:false},exchange(who,landing+ms),exchange(who,landing+90000)];
  });
  const failed = submit(three,landing+2500);
  events.push(...enter(three),failed,event(three,'timeout',landing+9000,{turnId:failed.turnId}),...enter(five));
  expect(report(events)).toMatchObject({
    latency:{medianMs:23000,p95Ms:64000,sampleSize:5,failures:1,abandoned:1}
  });
});

test('[EXP-02] count distinct first-visit senders in either mode, excluding repeat visits and nonparticipants',()=>{
  const messages = [submit(three,landing+1000,'practice'),submit(five,landing+1200)];
  const excluded = ['staff','bot','test'].flatMap((audience,i)=>{
    const who = {...player(20+i,3),audience};
    return [visit(who),submit(who,landing+4000)];
  });
  const returning = later(anotherThree);
  const events = [visit(three),visit(five),visit(anotherThree),visit(anotherFive),...messages,...messages,
    visit(returning,landing+day),submit(returning,landing+day+5000),...excluded];
  // Nonconsenting visitors contribute only to aggregate coverage.
  const coverage = {eligible:5,consenting:4,identifierResets:1};
  expect(report(events,landing+10*day,coverage)).toMatchObject({
    coverage,firstMessage:{numerator:2,denominator:4,rate:0.5},sampleSize:4,
    from:landing,asOf:landing+10*day
  });
});

test('[TRY-03/EXP-03] five-exchange completion excludes short arms, invited extensions and immature days',()=>{
  const completed = turns(five,5), partial = turns(anotherFive,4);
  const invited = {...player(30,5),audience:'extended_invite'};
  const recent = player(31,5);
  const events = [...enter(five),...completed,...enter(anotherFive),...partial,partial[0],
    exchange(anotherFive,landing+9000,'practice'),exchange(anotherFive,midnight),
    ...enter(invited),...turns(invited,5),visit(recent,midnight+1000),start(recent,midnight+2000)];
  const expected = {numerator:1,denominator:2,rate:0.5};
  const short = [...enter(three),...turns(three,3),...enter(anotherThree),...turns(anotherThree,1)];
  const asOf = midnight+60_000;
  expect(report(events,asOf)).toMatchObject({fiveComplete:expected});
  expect(report([...events,...short],asOf)).toMatchObject({
    fiveComplete:expected,arms:{3:{starters:2,fiveComplete:{denominator:0,rate:null}},
      5:{starters:2,fiveComplete:expected}},extended:{starters:1}
  });
  expect(report(short,asOf)).toMatchObject({fiveComplete:{numerator:0,denominator:0,rate:null}});
});

test('[TRY-03/EXP-03] turns four and five are unavailable to the short arm, never recorded as drop-offs',()=>{
  const short = [...enter(three),...turns(three,3),exchange(three,landing+6000,'practice')];
  const long = [...enter(five),...turns(five,5),...enter(anotherFive),...turns(anotherFive,4)];
  const unavailable = {numerator:0,denominator:0,rate:null};
  const longOnly = {4:{numerator:2,denominator:2,rate:1},5:{numerator:1,denominator:2,rate:0.5}};
  expect(report([...short,...long])).toMatchObject({
    completionByTurn:{3:{numerator:3,denominator:3,rate:1},...longOnly},
    arms:{3:{completionByTurn:{3:{numerator:1,denominator:1,rate:1},4:unavailable,5:unavailable}},
      5:{completionByTurn:longOnly}}
  });
});

for (const [id,offset,metric] of [['EXP-04',1,'nextDay'],['EXP-05',7,'daySeven']] as const) {
  test('['+id+'] return needs an exchange on UTC day '+offset+' and a fully observed window',()=>{
    const target = midnight+(offset-1)*day;
    const first = [three,five,anotherThree,anotherFive].flatMap(who=>[...enter(who),...turns(who,1)]);
    const noExchange = player(12,5);
    const recent = player(13,3);
    const events = [...first,...enter(noExchange),visit(later(noExchange),target+1),
      exchange(later(three),target,'practice'),exchange(later(three),target+1000),
      exchange(later(five),target+day-1),exchange(later(anotherThree),target-1),
      visit(later(anotherFive),target+2000),visit(recent,midnight+1),exchange(recent,midnight+2,'practice')];
    expect(report(events,target+day-1)).toMatchObject({[metric]:{denominator:0,rate:null}});
    expect(report(events,target+day)).toMatchObject({
      [metric]:{numerator:2,denominator:4,rate:0.5},
      arms:{3:{[metric]:{numerator:1,denominator:2}},5:{[metric]:{numerator:1,denominator:2}}}
    });
  });
}

test('[EXP-06] only mature trials with continuous live checkout and settled unrefunded purchases convert',()=>{
  const trialAt = landing+1000;
  const events = ['paid','refunded','pending','late','intent','simulated','interrupted','immature'].flatMap((kind,i)=>{
    const who = player(40+i,5);
    const at = kind==='immature'?trialAt+day:trialAt;
    const checkout = kind==='simulated'?'simulated':kind==='interrupted'?'interrupted':'live';
    const trial = {...start(who,at),checkout};
    const purchase = event(who,'subscription',at+(kind==='late'?30*day+1:day),{
      settled:kind!=='pending',refunded:kind==='refunded'
    });
    return [visit(who,at-1000),trial,...(kind==='intent'?[event(who,'register_intent',at+1)]:
      kind==='paid'?[purchase,{...purchase,id:uuid(999)}]:[purchase])];
  });
  expect(report(events,trialAt+30*day+1000)).toMatchObject({
    conversion:{numerator:1,denominator:5,rate:0.2}
  });
});

test('[EXP-07] deduplicate retries by turn, include timeouts and provider errors, separate quota denials',()=>{
  const [ok,retry,timeout,error,lost,quota] = Array.from({length:6},(_,i)=>submit(five,landing+2000+i));
  const end = (name:string,turn:typeof ok)=>event(five,name,landing+5000,{turnId:turn.turnId});
  const valid = {...exchange(five,landing+4000),turnId:ok.turnId};
  const events = [...enter(five),ok,valid,valid,retry,end('provider_error',retry),
    {...retry,id:uuid(500),at:landing+6000},{...exchange(five,landing+7000),turnId:retry.turnId},
    timeout,end('timeout',timeout),error,end('provider_error',error),
    lost,{...exchange(five,landing+5000),turnId:lost.turnId,retrievable:false},
    quota,end('quota_denied',quota),submit(five,landing+8000,'practice')];
  expect(report(events)).toMatchObject({
    reliability:{numerator:2,denominator:5,rate:0.4,quotaDenials:1}
  });
});

test('[TRY-03/EXP-08] costs include nonreturners and supplementary spend but divide by distinct returners per arm',()=>{
  const guests = [three,anotherThree,five,anotherFive];
  const expenses = guests.flatMap((who,i)=>[...enter(who),...turns(who,1),
    event(who,'spend',landing+5000,{trialMicros:[100,300,600,800][i],supplementaryMicros:50})]);
  const returns = [exchange(later(three),midnight),exchange(later(three),midnight+100)];
  expect(report([...expenses,...returns])).toMatchObject({arms:{
    3:{returnCost:{numerator:500,denominator:1,micros:500}},
    5:{returnCost:{numerator:1500,denominator:0,micros:null}}
  }});
  expect(report([...expenses,...returns,exchange(later(five),midnight),exchange(later(anotherFive),midnight+1)]))
    .toMatchObject({arms:{3:{returnCost:{micros:500}},5:{returnCost:{numerator:1500,denominator:2,micros:750}}}});
});

test('[TRY-03/EXP-09] one learner counts once for capture then independent reuse, separately by pack and arm',()=>{
  // Per-learner counts only. No word or player text enters the report.
  const learning = (who:typeof three,eligiblePairs:number,immediate:number,delayed:number,uncertain=0)=>
    event(who,'learning',landing+2*day,{eligiblePairs,immediate,delayed,uncertain});
  const physicsThree = player(51,3,physics), physicsFive = player(52,5,physics);
  const beginners = [three,anotherThree,five,anotherFive,physicsThree,physicsFive];
  const events = beginners.flatMap(who=>[...enter(who),...turns(who,1)]);
  const first = learning(three,3,2,1);
  expect(report([...events,first,first,learning(anotherThree,1,0,0,1),learning(five,1,0,1),
    learning(anotherFive,2,2,0),learning(physicsThree,1,0,1),learning(physicsFive,0,0,0)]))
    .toMatchObject({arms:{
      3:{captures:3,independentReuse:2,packs:{
        [three.pack]:{reuse:{numerator:1,denominator:2,rate:0.5}},
        [physics]:{reuse:{numerator:1,denominator:1,rate:1}}
      }},
      5:{captures:2,independentReuse:2,packs:{
        [five.pack]:{reuse:{numerator:2,denominator:2,rate:1}},
        [physics]:{reuse:{numerator:0,denominator:1,rate:0}}
      }}
    }});
});
