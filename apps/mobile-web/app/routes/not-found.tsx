import { Empty } from "../components/ui";
import { PageTransition } from "../components/transitions";
export default function NotFound() {
  return (
    <PageTransition>
      <div className="content-pad">
        <Empty title="这个页面找不到了">
          <p>链接可能不完整。回到活动列表，重新找到想看的安排。</p>
        </Empty>
      </div>
    </PageTransition>
  );
}
