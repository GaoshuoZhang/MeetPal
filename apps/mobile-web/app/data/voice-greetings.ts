export function voiceGreeting(now: string, name: string, variant = Math.random()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));
  const period = hour >= 5 && hour < 11 ? '上午好' : hour >= 11 && hour < 14 ? '中午好' : hour >= 14 && hour < 18 ? '下午好' : '晚上好';
  const who = name.trim() || '老朋友';
  const greetings = [
    `${period}，${who}，您想约大家一起做什么？`,
    `${who}，${period}！今天您想约大家一起做什么？`,
    `${period}，${who}！想约老朋友们一起做点什么？`,
    `${who}，${period}！您想叫上大家做什么呢？`,
    `${period}，${who}！今天想和大家一起做什么？`,
    `${who}，${period}！您想发起什么活动？`,
    `${period}，${who}！有什么活动想约大家参加？`,
    `${who}，${period}！告诉我您想约大家做什么吧。`,
  ];
  return greetings[Math.min(greetings.length - 1, Math.max(0, Math.floor(variant * greetings.length)))];
}

export const recognitionApologies = ['抱歉，刚才没有听清，请您再说一次。', '不好意思，我没听清楚，麻烦您再说一遍。', '抱歉，没能听清您说的话，请再说一次。'];
