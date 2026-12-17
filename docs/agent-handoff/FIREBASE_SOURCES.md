# Firebase source review

Reviewed December 16, 2026 US Eastern. [Integration and test results](SECURE_INTEGRATION.md).

## Search scope

I used GitHub repository stars as the requested popularity threshold. The following 15 repository queries each included `stars:>=10000`. GitHub marked all result sets complete for these queries. The union contained 13 repositories. Counts are a snapshot. Search can miss code or instructions absent from indexed metadata, topics and READMEs.

```text
firebase
firestore
org:firebase
firebase skills
firestore skills
topic:firebase topic:agent-skills
topic:firebase topic:claude-skills
firebase topic:agent-skills in:readme
firebase topic:claude-skills in:readme
"firebase" topic:skills in:readme
"firebase" topic:claude-code-skills in:readme
"firebase-auth-basics" in:readme
"firestore-rules-creation" in:readme
"firebase-security-rules-auditor" in:readme
"firebase" "SKILL.md" in:readme
```

## Material used

Six files were downloaded separately from the application and verified against Git blob hashes from the pinned trees. No third-party installer, function, script or agent from these downloads was run. The repository lockfile and build workflow are unchanged. The community skills tree was truncated, so coverage is limited to the identified blobs.

| Repository | Stars | Review decision |
| --- | ---: | --- |
| [google/skills](https://github.com/google/skills/blob/b1bd1fc39225d75993056b6e973509bb7d8327d6/skills/cloud/firebase-basics/SKILL.md) | 26,184 | Used the Firebase setup guidance for explicit project selection and CLI verification. Exercised only the demo project. |
| [sickn33/agentic-awesome-skills](https://github.com/sickn33/agentic-awesome-skills/blob/2819eb0e7273bf8f72f8e6beef4b74c4d23faa8a/skills/firebase/SKILL.md) | 51,621 | Checked emulator allow and deny cases, token claims and client boundaries. Reviewed its [platform guide](https://github.com/sickn33/agentic-awesome-skills/blob/2819eb0e7273bf8f72f8e6beef4b74c4d23faa8a/skills/firebase-app-platform/SKILL.md) as a secondary reference. |
| [firebase/functions-samples](https://github.com/firebase/functions-samples/blob/8a60d55bdeea0085fb26b40211dc550890d6f882/Node/quickstarts/auth-blocking-functions/functions/index.js) | 12,218 | Compared the Auth and [Firestore sync](https://github.com/firebase/functions-samples/blob/8a60d55bdeea0085fb26b40211dc550890d6f882/Node/quickstarts/firestore-sync-auth/functions/index.js) examples. Kept claim issuance outside the browser. No new cloud function. |
| [VoltAgent/claude-code-skills](https://github.com/VoltAgent/claude-code-skills/blob/5bf3e6921d9067e6245488203f15d9c342c04844/README.md) | 38,160 | Cross-checked Firebase skill names against existing Auth, Firestore rules and audit skills. Used as a directory only. |

## Other matches

| Repository | Stars | Why it was excluded |
| --- | ---: | --- |
| [supabase/supabase](https://github.com/supabase/supabase) | 116,052 | Different backend |
| [punkpeye/awesome-mcp-servers](https://github.com/punkpeye/awesome-mcp-servers) | 99,275 | General tool catalog |
| [appwrite/appwrite](https://github.com/appwrite/appwrite) | 58,970 | Different backend |
| [pubkey/rxdb](https://github.com/pubkey/rxdb) | 23,469 | Separate client data and synchronization layer |
| [googleapis/mcp-toolbox](https://github.com/googleapis/mcp-toolbox) | 17,275 | Additional database access path outside this review |
| [microg/GmsCore](https://github.com/microg/GmsCore) | 15,774 | Android services |
| [supertokens/supertokens-core](https://github.com/supertokens/supertokens-core) | 15,339 | Alternate identity service |
| [ory/kratos](https://github.com/ory/kratos) | 14,049 | Alternate identity service |
| [invertase/react-native-firebase](https://github.com/invertase/react-native-firebase) | 12,336 | React Native SDK outside the current web app |

## Authority for decisions

The [Firebase skills repository](https://github.com/firebase/agent-skills) was below the download threshold. The available local skills were `firebase-auth-basics`, `firestore-rules-creation` and `firebase-security-rules-auditor`. Popularity was a discovery filter. The technical review used Firebase documentation and local tests.

- [Custom claims](https://firebase.google.com/docs/auth/admin/custom-claims) and [session management](https://firebase.google.com/docs/auth/admin/manage-sessions) informed server-only approval and refresh tests.
- [Transactions](https://firebase.google.com/docs/firestore/manage-data/transactions) and [rule conditions](https://firebase.google.com/docs/firestore/security/rules-conditions) informed atomic saves, post-write pin validation and race cases.
- [Field restrictions](https://firebase.google.com/docs/firestore/security/rules-fields) informed the mutable-field allowlists and the residual nested validation finding.
- [Storage conditions](https://firebase.google.com/docs/storage/security/rules-conditions) informed file metadata checks and lookups of parent and owner records.
