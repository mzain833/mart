
import axios from "axios";

const baseURL =
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000/api/v1";

const apiClient = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    Accept: "application/json",
  },
});

let csrfToken = null;
let csrfTokenPromise = null;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const fetchCsrfToken = async () => {
  if (!csrfTokenPromise) {
    csrfTokenPromise = axios
      .get(`${baseURL}/auth/csrf-token`, {
        withCredentials: true,
        timeout: 15000,
        headers: {
          Accept: "application/json",
        },
      })
      .then(({ data }) => {
        const token = data?.data?.csrfToken;

        if (!token) {
          throw new Error("Unable to initialize CSRF protection.");
        }

        csrfToken = token;
        return token;
      })
      .finally(() => {
        csrfTokenPromise = null;
      });
  }

  return csrfTokenPromise;
};

apiClient.interceptors.request.use(async (config) => {
  if (config.data instanceof FormData) {
    config.headers.delete?.("Content-Type");

    if (!config.headers.delete) {
      delete config.headers["Content-Type"];
    }
  } else if (config.data && !config.headers["Content-Type"]) {
    config.headers["Content-Type"] = "application/json";
  }

  const method = (config.method || "GET").toUpperCase();

  if (!SAFE_METHODS.has(method)) {
    const token = csrfToken || (await fetchCsrfToken());

    config.headers.set
      ? config.headers.set("X-CSRF-Token", token)
      : (config.headers["X-CSRF-Token"] = token);
  }

  return config;
});

export default apiClient;
