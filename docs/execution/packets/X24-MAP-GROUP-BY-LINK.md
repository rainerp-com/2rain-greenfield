# X24-MAP-GROUP-BY-LINK
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46309837850
Review: Fable MERGE (2rain-missions X24-review.result.txt); notes N1-N5 ride the next slice.
Non-Critical. Governed to-one grouping applies to Maps and grouped reports across logistics, rentals, handyman work and field service.
Groups use linked record IDs and live titles. Missing links have their own group. Unreadable targets share the Restricted group.
The building block covers one direct, declared link. To-many links could duplicate source rows and report facts.
Customize and AI drafting pin the link and title binding IDs. Map link filters narrow the candidate scan before paging.
Provisional surface readers 71 (Map link grouping) and 72 (report revision v3). The integrator assigns final rungs.
## Test it yourself
Add a Map to a collection with an Address and a Link. Group by the Link and save. Verify records linked to the same target share a group, including when another target has the same title. Unlinked records appear under Unassigned.
Add a report to the same collection and choose the linked-record dimension. Count rows and compare the groups with the Map.
Open as a reader without target access and verify the linked title is withheld and the group is Restricted.
PostgreSQL company isolation, compact script-off browser, overflow, and preceding-reader checks passed at `6952037a8d8298990d879eb90749151e8d1b40d7`. [Evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302803076)
The [Planner Map regression](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302260839/job/141469896801), [reachability](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302260839/job/141469896962), [module naming](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46302260839/job/141469896806), and [report and language compatibility](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46301259418) passed.
Live model evals MG01–MG05 require model credentials. Final reader rung numbers are assigned at integration.
