# Decisions

Each important choice, who weighed it and why. Newest last.

## The big shrunk model is not for this Mac (25 December 2026)
Qwen4 35B at 2 bits needs 12 GB of memory beside everything else and 23 GB of disk. Published tests on 16 GB Macs: 4 % memory left
and about 4 GB swapped (gear-report.com, M4 Air), swap up to 9.6 GB (dev.to, M1 Pro), first word after 1.1 to 3.0 s, 17 to 29
tokens a second. Solomon wants practically instant answers with other apps open. Decision: the download was stopped; the app offers
this model only to Macs with 32 GB or more. Harder requests go to the person's own Claude, kept warm. Not measured here.
