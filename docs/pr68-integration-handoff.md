# SCRUM-162 review integration

[PR #68](https://github.com/efegormus/cs308/pull/68) introduced the shared review workflow.
Customers submit through `/api/customer/products/{id}/review`. Public product pages
read approved reviews from `/api/products/{id}/reviews`.

Product managers use a single `GET /api/product-management/comments` queue.
The `/decision` and compatibility `/moderation` actions both use the shared moderation service.

Run `dotnet test cs308.sln --filter FullyQualifiedName~ReviewRouteIntegrationTests`
to check route registration and ensure anonymous queue requests receive HTTP 401.
