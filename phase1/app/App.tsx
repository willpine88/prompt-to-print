import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { Studio } from "./src/Studio";

mount(() => (
  <Window id="main" title="Prompt to Print · Preview 0.1.1" defaultSize={{ width: 1060, height: 740 }}
    minSize={{ width: 850, height: 600 }}>
    <Studio />
  </Window>
));
