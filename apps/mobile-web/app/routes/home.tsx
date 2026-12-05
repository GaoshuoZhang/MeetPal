import { useMemo } from "react";
import { useApp } from "../data/store";
import { discover } from "../data/discovery";
import { DateCard } from "../components/cards";
import { PageTransition } from "../components/transitions";
export default function Home() {
  const db = useApp();
  const { teams, activities, discoveryIds, now } = db;
  const list = useMemo(
    () => discover({ teams, activities, discoveryIds, now }),
    [teams, activities, discoveryIds, now],
  );
  return (
    <PageTransition>
      <div className="discovery-feed">
        <h1 className="sr-only">活动</h1>
        {db.discoveryFallback && (
          <section className="content-pad" role="status">
            <h2 className="form-title">
              {db.geo?.city === "海外" ? "您所在地区" : db.geo?.city}
              暂时没有邀约
            </h2>
            <p className="form-intro">
              {db.discoveryFallback === "nearest"
                ? "看看离您较近的邀约。"
                : "看看其他城市的邀约。"}
            </p>
          </section>
        )}
        {list.length ? (
          list.map((item) => <DateCard key={item.item.id} invitation={item} />)
        ) : (
          <section className="content-pad">
            <h2 className="form-title">
              {db.location === "none"
                ? "先选择您所在的城市"
                : "这里还没有新的邀约"}
            </h2>
            <p className="form-intro">
              {db.location === "none"
                ? "点右上角的城市入口，定位附近或选择城市，就能看到当地的邀约。"
                : "可以从右上角换个城市看看，也可以从「发起」约邻居一起。"}
            </p>
          </section>
        )}
      </div>
    </PageTransition>
  );
}
