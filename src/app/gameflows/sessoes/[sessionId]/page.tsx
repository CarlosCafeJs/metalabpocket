import GameFlowPlay from './GameFlowPlay';

export default async function GameFlowSessionPage({params}:{params:Promise<{sessionId:string}>}){
  const {sessionId}=await params;
  return <GameFlowPlay sessionId={sessionId}/>;
}
