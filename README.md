# SmartFlow AI — Traffic intelligence workspace

A local web app with a conversational traffic assistant, a deterministic adaptive six-junction simulator, a local language-model adapter, route navigation and emergency coordination. No API key is needed for a locally running Ollama model.

## Start on Windows

1. Extract the entire ZIP, preserving its folder structure. Python 3.10+ must be installed.
2. Double-click START-SMARTFLOW.bat. The browser opens http://127.0.0.1:8766. Leave the terminal open while you use it.
3. If you already have Ollama and a local model, start Ollama and click the refresh icon next to the model selector. Select an installed model.
4. If no model is installed, double-click INSTALL-LOCAL-MODEL.bat to download Qwen2.5 3B, then refresh the model list. Internet access is needed for this initial download; speed depends on hardware. Alternatively use any compatible installed local Ollama model. The batch script does not install Ollama itself.
5. Without Ollama the deterministic demo still works. Responses are explicitly tagged “Rule-based demo response”; this is not a language model.

macOS/Linux: in this folder, run `python3 server.py`. To change port: `python3 server.py --port 8767`. Website is loopback-only; no public hosting or third-party API. Close terminal or press Ctrl+C to stop.

## Try the assistant

- Analyse the current traffic situation.
- Forecast congestion at J2.
- Add 25 cars to J2 East.
- Dispatch an ambulance from J1 to J6.
- Simulate an accident between J2 and J3.
- Find the best route from J2 to J3.
- Reopen road J2 to J3.
- Review and recommend signal timings.
- Set J2 East green to 18 seconds.

In full LLM mode conversation history (up to eight recent messages) and current structured synthetic traffic data are sent to the local model, which returns a response and optional structured action. Confirm actions in chat before changes occur. The optional Automatic LLM timing review periodically requests local model timing recommendations and applies only validated timings, never incidents or emergency dispatches. It may take time to load the model. If a model call fails, the controller continues independently. Use the deterministic scenario buttons any time. A route selected in the route planner refreshes every five seconds.

## Architecture

- traffic.py: authoritative synthetic network with six nodes, seven bidirectional roads, directional queue counts, simulated arrivals, one eligible green approach at a time, bounded durations, amber (3s) and all-red clearance (2s), age-based fairness, route priority for ambulances/fire engines, incident closures, Dijkstra routing with weighted time/delay and simple 60-second queue projection.
- assistant.py: Ollama HTTP API adapter with traffic-specific system instructions, structured JSON response, recent conversation context and separate deterministic fallback.
- server.py: local Python HTTP server, scoped API, simulation loop, optional LLM advisory review, proposal validation, confirmation and expiry.
- web/: responsive original chat interface and traffic network dashboard.
- intersection/: preserved earlier 3D single-junction ML + RL frontend; it is an independent simulation, not connected to the six-junction network. In this package it runs in standalone mode without the earlier SQLite server.

## Important limits

This is a research prototype, not a new foundation model or a trained custom LLM. It uses an existing local language model specialized with instructions and traffic context; weights are not included. The queue-based controller and emergency handling are deterministic and independent of the model. Forecasting in the new network is a simple projection, not a trained ML forecast. Accidents, vehicles, routes, times, and junctions are synthetic. It cannot detect live accidents, access GPS/cameras, control actual signals, provide real-world navigation, or establish public-road safety. The previous independent 3D lab contains trained simulated ML/RL; those models do not control the new network.

Automatic signal adjustment is simulated and bounded; LLM timing changes expire after 90 simulated seconds. Model-generated prose can be incorrect; validate against dashboard data. State and chat are memory-only and reset on restart. Model inference is local and may be slow. Real deployment needs verified data ingestion, trained forecasting, validated signal controllers, emergency authentication, and independent engineering/road-authority review.

## Verification

`python -m unittest discover -s tests -v`

Tests cover signal phase transitions, timing bounds, emergency trips and rerouting, road closure and disconnected routes, fallback commands, model adapter, the real HTTP endpoints with a mocked Ollama response, confirmation, and origin validation. No actual Ollama weights were available in the development environment; live inference must be verified after connecting a model. 
