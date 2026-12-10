import useProjectStore from "../stores/projectStore";
import PitchList from "./PitchList";
import WatchlistView from "./WatchlistView";
import DecisionsView from "./DecisionsView";
import PortfolioView from "./PortfolioView";

const VIEWS = {
  pitches: PitchList,
  watchlist: WatchlistView,
  decisions: DecisionsView,
  portfolio: PortfolioView,
};

export default function FundView({ projectId, projectName, projectRole }) {
  const tab = useProjectStore((s) => s.tab);
  const View = VIEWS[tab] || PitchList;
  return <View key={`${projectId}-${tab}`} projectId={projectId} projectName={projectName} projectRole={projectRole} />;
}
