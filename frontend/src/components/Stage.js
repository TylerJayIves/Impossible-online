import React from "react";
import Lobby from "./Lobby";
import QuestionStage from "./QuestionStage";
import GridStage from "./GridStage";
import { GameOver, JackpotDecision, RoundIntro, Summary } from "./Stages";

/** The main screen for the current phase. Used by the game and by the stream view (with no player). */
export default function Stage({ state, game, me }) {
  const props = { state, game, me };
  const { phase } = state;
  if (phase === "lobby") return <Lobby {...props} />;
  if (phase.endsWith("_intro")) return <RoundIntro {...props} />;
  if (phase === "r1_summary" || phase === "grid_summary") return <Summary {...props} />;
  if (phase.startsWith("grid_") && phase !== "grid_intro" && phase !== "grid_summary") return <GridStage {...props} />;
  if (phase === "jackpot_decision") return <JackpotDecision {...props} />;
  if (phase === "game_over") return <GameOver {...props} />;
  return <QuestionStage {...props} />;
}
