import { fetchPage } from "./_lib";

export function GET(request: Request) {
  return fetchPage(request);
}
