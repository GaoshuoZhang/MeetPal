import { Empty } from "../components/ui";
import { PageTransition } from "../components/transitions";
export default function NotFound() {
  return (
    <PageTransition>
      <div className="content-pad">
        <Empty title="这个页面找不到了">
          <p>链接可能已失效，请返回活动列表。</p>
        </Empty>
      </div>
    </PageTransition>
  );
}
