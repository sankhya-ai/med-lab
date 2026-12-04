# Med-Lab harness rules

- Research use only. Not a medical device. Never present mock output as a finding.
- Med-lab code lives in `packages/med-lab`. The other packages are the pi runtime (MIT, Earendil Inc.) and follow upstream conventions: top-level imports only, no `any` unless needed, erasable TypeScript only.
- Keep answers short and specific. State what is unverified.
- Ask before removing functionality that appears intentional.
