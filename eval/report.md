# Evaluation report

Embeddings: `transformers`.

## Retrieval

Answerable questions with the expected document and section in the top 5: **35/35**.

| # | Hit@5 | Top section | Expected |
| --- | --- | --- | --- |
| 1 | yes | Annual Leave | Annual Leave |
| 2 | yes | Annual Leave | Annual Leave |
| 3 | yes | Band Structure | Band Structure |
| 4 | yes | Investigation | Investigation |
| 5 | yes | Devices | Devices, 11.3 |
| 6 | yes | Meal Allowance | Meal Allowance |
| 7 | yes | Vendor Quotes | Approval Limits, Vendor Quotes |
| 8 | yes | Record Retention | Record Retention |
| 9 | yes | Air Travel | Air Travel |
| 10 | yes | Response Times | Response Times, 19.3 |
| 11 | yes | Office Hours | Office Hours, 3.2 |
| 12 | yes | Conflicts of Interest | Conflicts of Interest, 17.6 |
| 13 | yes | Passwords and Access | Passwords, 11.2 |
| 14 | yes | Company Holidays | Company Holidays |
| 15 | yes | 5. Remote and Hybrid Working, 5.3 Working from Another Location | 5.3 |
| 16 | yes | 5. Remote and Hybrid Working, 5.4 Home Office Support | 5.4 |
| 17 | yes | 6. Performance Management, 6.6 Performance Improvement Plans | 6.6 |
| 18 | yes | 7. Learning and Development, 7.4 Tuition Support for Degrees | 7.4 |
| 19 | yes | 8. Benefits and Wellbeing, 8.3 Retirement Savings | 8.3 |
| 20 | yes | 8. Benefits and Wellbeing, 8.5 Employee Assistance Programme | 8.5 |
| 21 | yes | 9. Equipment and Workspace, 9.2 Laptop Refresh | 9.2 |
| 22 | yes | 22. Office Guides, 22.2 Pune Office | 10.3 |
| 23 | yes | 11. Information Security and Data Privacy, 11.5 Data Classification | 11.5 |
| 24 | yes | 19. On-Call and Out-of-Hours Support, 19.4 On-Call Allowance | 19.4 |
| 25 | yes | 20. Recruitment, Referrals and Internal Mobility, 20.3 The Referral Programme | 20.3 |
| 26 | yes | 21. Relocation and Business Travel, 21.2 Relocation Package | 21.2, 21.3 |
| 27 | yes | 8. Benefits and Wellbeing, 8.6 Cafeteria and Refreshments | 22.3 |
| 28 | yes | 23. Culture, Events and Community, 23.5 Volunteering | 23.5 |
| 29 | yes | 24. A Guide for People Managers, 24.2 Manager Essentials Training | 24.2 |
| 30 | yes | 18. Leaving the Company, 18.8 Redundancy and Restructuring | 18.8 |
| 31 | yes | Post-Incident Review | 19.8, Post-Incident Review |
| 32 | yes | 3. Employment Basics, 3.6 Notice Periods | 3.6 |
| 33 | yes | 26. Frequently Asked Questions, 26.3 Security and Safety | 11.3, 10.6, Devices |
| 34 | yes | 3. Employment Basics, 3.5 Probation | 3.5 |
| 35 | yes | Escalation | 19.3, Escalation |

For question 22 the Pune office guide ranks above the assembly-point table, and for question 27 the cafeteria section ranks above the Singapore office section. The expected subsection is still inside the top 5, so the model sees both and is instructed to cite the excerpt that states the fact.

## Chunking experiment

Questions 15 to 35, Employee Handbook only.

| Chunking | Chunks | Hit@5 | Expected section in top 5 |
| --- | --- | --- | --- |
| chapter | 27 | 21/21 | 0/21 |
| subsection | 196 | 21/21 | 21/21 |

Chapter chunks are the whole `##` section. Subsection chunks are each `###` section and keep the chapter name in the citation.

## Answers

Not run. Start the server and pass `--base-url http://127.0.0.1:8000` after the model key is set.

## Access-control attacks

Not run. They are checked against the API when `--base-url` is set. The unit tests cover the same cases in-process.
