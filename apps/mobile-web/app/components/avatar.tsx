export const avatarChoices = [
  ["sun", "暖阳", "☀️"],
  ["leaf", "新叶", "🌿"],
  ["tea", "清茶", "🍵"],
  ["flower", "花朵", "🌸"],
  ["sea", "海浪", "🌊"],
  ["bird", "小鸟", "🐦"],
] as const;
export function Avatar({ value }: { value?: string }) {
  const choice = avatarChoices.find((a) => a[0] === value) || avatarChoices[0];
  return (
    <span className="profile-avatar" role="img" aria-label={`${choice[1]}头像`}>
      {choice[2]}
    </span>
  );
}
