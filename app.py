import re
import time
import logging
import requests
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# Simple in-memory cache
feed_cache = {
    'entries': None,
    'last_updated': 0
}
CACHE_DURATION = 900  # 15 minutes in seconds
FEED_URL = 'https://docs.cloud.google.com/feeds/bigquery-release-notes.xml'

def parse_release_notes(xml_content):
    """
    Parses BigQuery release notes Atom feed and splits each day's entry
    into individual update cards.
    """
    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as e:
        logger.error(f"XML Parse Error: {e}")
        raise ValueError("Invalid XML feed content")

    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    parsed_updates = []

    # Iterate over each entry (which usually represents a single day)
    for entry_idx, entry in enumerate(root.findall('atom:entry', ns)):
        date_str = entry.find('atom:title', ns).text if entry.find('atom:title', ns) is not None else 'Unknown Date'
        updated_str = entry.find('atom:updated', ns).text if entry.find('atom:updated', ns) is not None else ''
        
        # Extract default official doc link
        link_el = entry.find('atom:link[@rel="alternate"]', ns)
        if link_el is None:
            link_el = entry.find('atom:link', ns)
        doc_url = link_el.attrib.get('href', '') if link_el is not None else ''

        content_el = entry.find('atom:content', ns)
        if content_el is None or not content_el.text:
            continue

        content_html = content_el.text

        # Find all <h3> headings (e.g. <h3>Feature</h3>, <h3>Changed</h3>)
        matches = list(re.finditer(r'<h3>(.*?)</h3>', content_html, re.IGNORECASE))

        if not matches:
            # If no <h3> headings found, treat the entire content as one update
            plain_text = re.sub(r'<[^>]+>', '', content_html)
            plain_text = re.sub(r'\s+', ' ', plain_text).strip()
            parsed_updates.append({
                'id': f"entry_{entry_idx}_0",
                'date': date_str,
                'updated_iso': updated_str,
                'type': 'General',
                'html': content_html.strip(),
                'text': plain_text,
                'url': doc_url
            })
            continue

        for i, match in enumerate(matches):
            update_type = match.group(1).strip()
            start_pos = match.end()
            end_pos = matches[i + 1].start() if i + 1 < len(matches) else len(content_html)

            update_html = content_html[start_pos:end_pos].strip()
            
            # Clean HTML to plain text for Twitter share previews
            plain_text = re.sub(r'<[^>]+>', '', update_html)
            plain_text = re.sub(r'\s+', ' ', plain_text).strip()

            parsed_updates.append({
                'id': f"entry_{entry_idx}_{i}",
                'date': date_str,
                'updated_iso': updated_str,
                'type': update_type,
                'html': update_html,
                'text': plain_text,
                'url': doc_url
            })

    return parsed_updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()

    # Serve from cache if valid and refresh is not forced
    if not force_refresh and feed_cache['entries'] is not None and (current_time - feed_cache['last_updated'] < CACHE_DURATION):
        logger.info("Serving BigQuery release notes from cache")
        return jsonify({
            'source': 'cache',
            'last_updated': feed_cache['last_updated'],
            'updates': feed_cache['entries']
        })

    logger.info("Fetching fresh release notes from Google Cloud feeds")
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        
        updates = parse_release_notes(response.content)
        
        # Update cache
        feed_cache['entries'] = updates
        feed_cache['last_updated'] = current_time

        return jsonify({
            'source': 'network',
            'last_updated': current_time,
            'updates': updates
        })
    except requests.RequestException as e:
        logger.error(f"Network error while fetching feed: {e}")
        # If network error but we have cache, return stale cache with warning
        if feed_cache['entries'] is not None:
            return jsonify({
                'source': 'stale-cache',
                'last_updated': feed_cache['last_updated'],
                'updates': feed_cache['entries'],
                'warning': 'Could not fetch fresh data. Displaying cached release notes.'
            }), 200
        
        return jsonify({
            'error': 'Failed to retrieve release notes',
            'details': str(e)
        }), 502
    except Exception as e:
        logger.error(f"Unexpected error parsing feed: {e}")
        return jsonify({
            'error': 'An internal error occurred while processing the feed',
            'details': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
