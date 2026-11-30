import { UserRound } from "lucide-react";
import { useProfile } from "../profile/profileStore";

export default function UserAvatar({ className = "h-9 w-9", iconClassName = "h-[18px] w-[18px]" }: { className?: string; iconClassName?: string }) {
  const { avatar } = useProfile();
  if (avatar) return <img src={avatar} alt="" className={`${className} shrink-0 rounded-full object-cover`} />;
  return (
    <span className={`${className} flex shrink-0 items-center justify-center rounded-full bg-ink text-surface`}>
      <UserRound className={iconClassName} strokeWidth={1.6} />
    </span>
  );
}
