# FoodHub verification

Use a local test database for actions that create registrations, orders, donations or approval history. Use fictional data. The normal npm test command does not require sample user accounts or an already running server.

## Automated checks

Run `npm test` from the project root with the PostgreSQL service running. Six checks cover the schema and database connection, public files, catalog and menu images, city filtering and input validation, logged-out dashboard access, and totals based on saved order lines. Zero failures is the expected result. Order checks are more informative when there is at least one order.

## Manual checks

| Scenario | Action | Expected result |
| --- | --- | --- |
| Saved address | Edit a customer profile and reload | Address remains visible and appears at the next checkout |
| Search and save | Search for Pizza, click the heart, then select Saved | The saved restaurant appears in the current browser |
| Basket | Add one ₹240 Chicken Biryani and one ₹180 Veg Biryani at Dum House. Refresh checkout | Both quantities remain 1 |
| No discount | Use Review total without a coupon | Items ₹420, delivery ₹40, discount ₹0, total ₹460 |
| Percent coupon | Enter FEAST20 and review again | Discount ₹84, total ₹376 with the sample prices |
| Invalid coupon | Enter a fictional code | An error appears and no order is placed |
| Restaurant workflow | Use an approved restaurant account with a dish. Order as a customer and complete it from the restaurant dashboard | The customer sees Delivered. Sales and spending increase by the final amount |
| History | Change or archive the dish after delivery | The original order keeps its item name and price |
| Approval | Register an NGO and verify its code | It appears as pending. Access becomes available after approval |
| Donation | Offer 10 boxes for 10 people in the NGO's city. Accept, pick up and complete as the NGO | The donor and admin can see completion. Estimated servings rise by 10 |
| Privacy | Sign in under a different role | The other role's protected dashboard stays inaccessible |
| Mobile | Check 320, 375 and 390 pixel viewport widths in browser developer tools | No horizontal page scrolling on home, menu, checkout, profile or order history |

The sample catalog is for browsing and pricing tests. Use a restaurant you register and approve for a full two-sided order demonstration. When checking totals only, stop before pressing Place order.
