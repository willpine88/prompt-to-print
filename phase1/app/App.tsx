import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { Studio } from "./src/Studio";
import { BUILD, VERSION } from "./src/updates";

mount(() => (
  <Window id="main" title={"Prompt to Print · v" + VERSION + " · build " + BUILD} defaultSize={{ width: 1060, height: 740 }}
    minSize={{ width: 850, height: 600 }}>
    <Studio />
  </Window>
));
