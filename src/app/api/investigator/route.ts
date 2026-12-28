/**
 * RETRACE Server-Side AI Investigator Proxy Route
 * Step 8 Server-Side Credential Isolation & SSRF Defense
 *
 * Route: POST /api/investigator
 *
 * Security Invariants:
 * 1. API keys remain strictly server-side; NEVER sent to or returned to the browser.
 * 2. SSRF Protection: Blocks cloud metadata services (169.254.169.254), AWS/GCP/Azure
 *    internal endpoints, and private network addresses for remote requests.
 * 3. Request size limit: Rejects payloads > 256KB.
 * 4. Request timeout: 30s timeout enforcement.
 * 5. Credentials and sensitive evidence bodies are omitted from server logs.
 */

import { NextRequest, NextResponse } from 'next/server';
import { redactSecretString } from '@/lib/security/dataClassification';

const MAX_PAYLOAD_BYTES = 256 * 1024; // 256 KB

/**
 * Validates a target URL against SSRF vulnerabilities.
 */
export function validateUrlForSsrf(
  targetUrl: string,
  allowLocalhost = false
): { allowed: boolean; reason?: string } {
  try {
    const parsed = new URL(targetUrl);

    // 1. Protocol check
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { allowed: false, reason: `Disallowed protocol: ${parsed.protocol}. Only HTTP and HTTPS are permitted.` };
    }

    // 2. Reject embedded credentials in URLs
    if (parsed.username || parsed.password) {
      return { allowed: false, reason: 'SSRF blocked: Embedded credentials in target URLs are prohibited.' };
    }

    const hostname = parsed.hostname.toLowerCase();

    // 3. Port check: block dangerous internal services unless standard web ports
    const port = parsed.port ? parseInt(parsed.port, 10) : (parsed.protocol === 'https:' ? 443 : 80);
    const DANGEROUS_PORTS = [21, 22, 23, 25, 53, 110, 111, 135, 139, 143, 445, 1433, 1521, 2375, 2376, 3306, 3389, 5432, 5900, 6379, 8000, 9200, 11211, 27017];
    if (DANGEROUS_PORTS.includes(port)) {
      return { allowed: false, reason: `SSRF blocked: Port ${port} is a restricted service port.` };
    }

    // 4. Block Cloud Metadata Services
    if (
      hostname === '169.254.169.254' ||
      hostname === 'metadata.google.internal' ||
      hostname === '100.100.100.200' ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.local')
    ) {
      return { allowed: false, reason: 'SSRF blocked: Access to cloud metadata endpoints is prohibited.' };
    }

    // 5. Localhost / Loopback
    const isLoopback =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]' ||
      hostname === '0.0.0.0' ||
      hostname.startsWith('127.');

    if (isLoopback && !allowLocalhost) {
      return { allowed: false, reason: 'SSRF blocked: Remote AI requests cannot target loopback or localhost addresses.' };
    }

    // 6. IPv6 check: unique local (fc00::/7), link-local (fe80::/10), IPv4-mapped (::ffff:)
    const normalizedIpv6 = hostname.replace(/^\[|\]$/g, '');
    if (normalizedIpv6.startsWith('fe80:') || normalizedIpv6.startsWith('fc00:') || normalizedIpv6.startsWith('fd')) {
      if (!allowLocalhost) {
        return { allowed: false, reason: 'SSRF blocked: Private IPv6 address is disallowed.' };
      }
    }
    if (normalizedIpv6.startsWith('::ffff:')) {
      if (!allowLocalhost) {
        return { allowed: false, reason: 'SSRF blocked: IPv4-mapped loopback/private address is disallowed.' };
      }
    }

    // 7. Private RFC1918 IPv4 ranges (for remote provider requests)
    if (!allowLocalhost) {
      const parts = hostname.split('.').map(Number);
      if (parts.length === 4 && parts.every((p) => !isNaN(p) && p >= 0 && p <= 255)) {
        // 10.0.0.0/8
        if (parts[0] === 10) return { allowed: false, reason: 'SSRF blocked: Private network (10.0.0.0/8) is disallowed.' };
        // 172.16.0.0/12
        if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
          return { allowed: false, reason: 'SSRF blocked: Private network (172.16.0.0/12) is disallowed.' };
        }
        // 192.168.0.0/16
        if (parts[0] === 192 && parts[1] === 168) {
          return { allowed: false, reason: 'SSRF blocked: Private network (192.168.0.0/16) is disallowed.' };
        }
        // 169.254.0.0/16 (Link local)
        if (parts[0] === 169 && parts[1] === 254) {
          return { allowed: false, reason: 'SSRF blocked: Link-local range (169.254.0.0/16) is disallowed.' };
        }
      }
    }

    return { allowed: true };
  } catch (err: any) {
    return { allowed: false, reason: `Malformed URL: ${err.message || 'invalid'}` };
  }
}

export async function POST(req: NextRequest) {
  try {
    // 1. Enforce payload size limit
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Payload size exceeds the 256KB safe limit.' },
        { status: 413 }
      );
    }

    const bodyText = await req.text();
    if (bodyText.length > MAX_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Payload size exceeds the 256KB safe limit.' },
        { status: 413 }
      );
    }

    let payload: any;
    try {
      payload = JSON.parse(bodyText);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
    }

    const { action, endpointUrl, quarantinedPrompt, modelIdentifier } = payload;

    // Default target endpoint from server environment if configured
    const targetEndpoint =
      endpointUrl?.trim() ||
      process.env.RETRACE_REMOTE_AI_ENDPOINT ||
      'https://api.openai.com/v1/chat/completions';

    // Validate target endpoint with SSRF safeguards
    const ssrfCheck = validateUrlForSsrf(targetEndpoint, false);
    if (!ssrfCheck.allowed) {
      return NextResponse.json(
        { error: ssrfCheck.reason || 'Target URL failed security verification.' },
        { status: 403 }
      );
    }

    // Server-side API key (Never revealed to browser)
    const serverApiKey = process.env.RETRACE_REMOTE_AI_KEY || process.env.OPENAI_API_KEY;

    // Handle Connection Test Action
    if (action === 'test_connection') {
      if (!serverApiKey) {
        return NextResponse.json({
          ok: false,
          error:
            'No server-side API key configured (RETRACE_REMOTE_AI_KEY). Set this in server environment or use the offline Deterministic / Local Provider.',
        });
      }

      // Check external provider reachability
      try {
        const testRes = await fetch(targetEndpoint, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${serverApiKey}`,
          },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });

        return NextResponse.json({
          ok: testRes.status < 500,
          status: testRes.status,
          message: `Endpoint verified. Provider responded with HTTP ${testRes.status}.`,
        });
      } catch (err: any) {
        return NextResponse.json({
          ok: false,
          error: `Connection test failed: ${redactSecretString(err.message || 'Network error')}`,
        });
      }
    }

    // Handle Execute Investigation Action
    if (action === 'execute') {
      if (!serverApiKey) {
        return NextResponse.json(
          {
            error:
              'Server-side API key is not configured. External AI calls require RETRACE_REMOTE_AI_KEY in server environment. Switch to Deterministic Engine or Local Model in settings.',
          },
          { status: 422 }
        );
      }

      const model = modelIdentifier || process.env.RETRACE_AI_MODEL || 'gpt-4o-mini';

      const externalRes = await fetch(targetEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serverApiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'user',
              content: quarantinedPrompt,
            },
          ],
          temperature: 0.1,
          response_format: { type: 'json_object' },
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(28000),
      });

      if (!externalRes.ok) {
        const errText = await externalRes.text().catch(() => '');
        return NextResponse.json(
          {
            error: `Remote AI provider returned HTTP ${externalRes.status}: ${redactSecretString(errText.slice(0, 200))}`,
          },
          { status: externalRes.status }
        );
      }

      const externalData = await externalRes.json();
      const rawOutput =
        externalData.choices?.[0]?.message?.content ||
        externalData.response ||
        '';

      return NextResponse.json({
        rawOutput,
        modelIdentifier: model,
      });
    }

    return NextResponse.json({ error: 'Unknown action specified.' }, { status: 400 });
  } catch (err: any) {
    const safeError = redactSecretString(err.message || 'Internal proxy error');
    return NextResponse.json({ error: safeError }, { status: 500 });
  }
}
