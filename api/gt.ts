import { googleTranslate } from "./_lib";

export function GET(request: Request) {
  return googleTranslate(request);
}
