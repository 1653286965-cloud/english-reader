const RIGHTS_FEED_ONLY =
  '仅使用来源公开 RSS/Atom 订阅实际提供的标题、摘要或正文；版权归原出版方与作者，内容仅用于个人语言学习，不绕过付费墙。'

export const SOURCES = [
  {
    id: 'guardian',
    name: 'The Guardian',
    homepage: 'https://www.theguardian.com/',
    sourceType: 'news',
    region: 'europe',
    rights: RIGHTS_FEED_ONLY,
    license: 'Guardian 公开 RSS；版权归 Guardian News & Media。',
    feeds: [
      {
        url: 'https://www.theguardian.com/world/rss',
        section: 'World',
        topic: 'world'
      },
      {
        url: 'https://www.theguardian.com/business/rss',
        section: 'Business',
        topic: 'business'
      },
      {
        url: 'https://www.theguardian.com/technology/rss',
        section: 'Technology',
        topic: 'technology'
      },
      {
        url: 'https://www.theguardian.com/science/rss',
        section: 'Science',
        topic: 'science'
      },
      {
        url: 'https://www.theguardian.com/culture/rss',
        section: 'Culture',
        topic: 'culture'
      }
    ]
  },
  {
    id: 'the-conversation',
    name: 'The Conversation',
    homepage: 'https://theconversation.com/',
    sourceType: 'analysis',
    region: 'global',
    rights:
      'The Conversation 公开 Atom 全文；知识共享署名—禁止演绎（CC BY-ND），保留作者与来源署名。',
    license: 'CC BY-ND 4.0（以原文页面标注为准）',
    feeds: [
      {
        url: 'https://theconversation.com/articles.atom',
        section: 'Analysis',
        topic: 'world'
      }
    ]
  },
  {
    id: 'science-daily',
    name: 'ScienceDaily',
    homepage: 'https://www.sciencedaily.com/',
    sourceType: 'aggregator',
    region: 'north-america',
    rights: RIGHTS_FEED_ONLY,
    license: 'ScienceDaily 公开 RSS 摘要；版权归 ScienceDaily 及原作者。',
    feeds: [
      {
        url: 'https://www.sciencedaily.com/rss/top/science.xml',
        section: 'Science',
        topic: 'science'
      },
      {
        url: 'https://www.sciencedaily.com/rss/top/technology.xml',
        section: 'Technology',
        topic: 'technology'
      },
      {
        url: 'https://www.sciencedaily.com/rss/health_medicine.xml',
        section: 'Health',
        topic: 'health'
      },
      {
        url: 'https://www.sciencedaily.com/rss/top/environment.xml',
        section: 'Environment',
        topic: 'environment'
      },
      {
        url: 'https://www.sciencedaily.com/rss/top/society.xml',
        section: 'Society',
        topic: 'education'
      }
    ]
  },
  {
    id: 'un-news',
    name: 'UN News',
    homepage: 'https://news.un.org/',
    sourceType: 'official',
    region: 'global',
    rights: RIGHTS_FEED_ONLY,
    license: '联合国新闻公开 RSS 摘要；版权归 United Nations。',
    feeds: [
      {
        url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml',
        section: 'Global',
        topic: 'world'
      }
    ]
  },
  {
    id: 'voa-learning-english',
    name: 'VOA Learning English',
    homepage: 'https://learningenglish.voanews.com/',
    sourceType: 'learning',
    region: 'north-america',
    rights: RIGHTS_FEED_ONLY,
    license: 'VOA Learning English 公开 RSS；VOA 内容通常属于美国公共领域，以原文标注为准。',
    feeds: [
      {
        url: 'https://learningenglish.voanews.com/api/zq$omekvi_',
        section: 'Learning English',
        topic: 'education'
      }
    ]
  },
  {
    id: 'nasa',
    name: 'NASA',
    homepage: 'https://www.nasa.gov/',
    sourceType: 'official',
    region: 'north-america',
    rights: RIGHTS_FEED_ONLY,
    license: 'NASA 公开 RSS；NASA 内容通常属于美国公共领域，第三方素材除外。',
    feeds: [
      {
        url: 'https://www.nasa.gov/feed/',
        section: 'Science',
        topic: 'science'
      },
      {
        url: 'https://www.nasa.gov/earth/feed/',
        section: 'Earth',
        topic: 'environment'
      },
      {
        url: 'https://www.nasa.gov/technology/feed/',
        section: 'Technology',
        topic: 'technology'
      },
      {
        url: 'https://www.nasa.gov/humans-in-space/feed/',
        section: 'Space',
        topic: 'science'
      },
      {
        url: 'https://science.nasa.gov/feed/',
        section: 'Science',
        topic: 'science'
      }
    ]
  },
  {
    id: 'npr',
    name: 'NPR',
    homepage: 'https://www.npr.org/',
    sourceType: 'news',
    region: 'north-america',
    rights: RIGHTS_FEED_ONLY,
    license: 'NPR 公开 RSS 实际提供的内容；版权归 NPR 及原作者。',
    feeds: [
      {
        url: 'https://feeds.npr.org/1001/rss.xml',
        section: 'News',
        topic: 'world'
      },
      {
        url: 'https://feeds.npr.org/1004/rss.xml',
        section: 'World',
        topic: 'world'
      },
      {
        url: 'https://feeds.npr.org/1006/rss.xml',
        section: 'Business',
        topic: 'business'
      },
      {
        url: 'https://feeds.npr.org/1019/rss.xml',
        section: 'Technology',
        topic: 'technology'
      },
      {
        url: 'https://feeds.npr.org/1032/rss.xml',
        section: 'Science',
        topic: 'science'
      },
      {
        url: 'https://feeds.npr.org/1048/rss.xml',
        section: 'Culture',
        topic: 'culture'
      }
    ]
  },
  {
    id: 'bbc',
    name: 'BBC World',
    homepage: 'https://www.bbc.com/news/world',
    sourceType: 'news',
    region: 'europe',
    rights: RIGHTS_FEED_ONLY,
    license: 'BBC 公开 RSS；版权归 British Broadcasting Corporation。',
    feeds: [
      {
        url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
        section: 'World',
        topic: 'world'
      }
    ]
  },
  {
    id: 'al-jazeera',
    name: 'Al Jazeera English',
    homepage: 'https://www.aljazeera.com/',
    sourceType: 'news',
    region: 'middle-east',
    rights: RIGHTS_FEED_ONLY,
    license: 'Al Jazeera 公开 RSS；版权归 Al Jazeera Media Network。',
    feeds: [
      {
        url: 'https://www.aljazeera.com/xml/rss/all.xml',
        section: 'International',
        topic: 'world'
      }
    ]
  },
  {
    id: 'dw',
    name: 'DW',
    homepage: 'https://www.dw.com/en/',
    sourceType: 'news',
    region: 'europe',
    rights: RIGHTS_FEED_ONLY,
    license: 'Deutsche Welle 公开 RSS；版权归 Deutsche Welle。',
    feeds: [
      {
        url: 'https://rss.dw.com/rdf/rss-en-world',
        section: 'World',
        topic: 'world'
      }
    ]
  },
  {
    id: 'france-24',
    name: 'France 24',
    homepage: 'https://www.france24.com/en/',
    sourceType: 'news',
    region: 'europe',
    rights: RIGHTS_FEED_ONLY,
    license: 'France 24 公开 RSS；版权归 France Médias Monde。',
    feeds: [
      {
        url: 'https://www.france24.com/en/rss',
        section: 'International',
        topic: 'world'
      }
    ]
  },
  {
    id: 'cbc',
    name: 'CBC World',
    homepage: 'https://www.cbc.ca/news/world',
    sourceType: 'news',
    region: 'north-america',
    rights: RIGHTS_FEED_ONLY,
    license: 'CBC 公开 RSS；版权归 Canadian Broadcasting Corporation。',
    feeds: [
      {
        url: 'https://www.cbc.ca/webfeed/rss/rss-world',
        section: 'World',
        topic: 'world'
      }
    ]
  },
  {
    id: 'nhk-world',
    name: 'NHK World-Japan',
    homepage: 'https://www3.nhk.or.jp/nhkworld/en/news/',
    sourceType: 'news',
    region: 'asia-pacific',
    rights: RIGHTS_FEED_ONLY,
    license: 'NHK World-Japan 公开 RSS；版权归 NHK。',
    feeds: [
      {
        url: 'https://www3.nhk.or.jp/nhkworld/en/news/rss/all.xml',
        section: 'International',
        topic: 'world'
      }
    ]
  }
]
