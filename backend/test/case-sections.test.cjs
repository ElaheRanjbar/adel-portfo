const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Database } = require('../dist/backend/src/database.js');
const { PortfolioRepository } = require('../dist/backend/src/portfolio.repository.js');

test('section media, legacy canvas and normalized footer links survive saving and reopening', () => {
  const previous = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = ':memory:';
  const database = new Database();
  try {
    const repository = new PortfolioRepository(database);
    const data = repository.read();
    const detail = Object.values(data.detailedCaseStudies)[0];
    detail.contentBlocks = [
      { id: 'legacy-image', type: 'image', image: '/old.png', note: 'Before', width: 'half' },
    ];
    detail.gallery = [{ image: '/old-slide.png', caption: 'Legacy slide' }];
    detail.sections.push({
      id: 'new-media',
      title: 'Results',
      contentOrder: ['editor', 'slider'],
      html: '<p><span style="color:#397bff;position:fixed;background:url(https://example.com)">Story</span></p>',
      gallery: [{ image: '/slide.png', caption: 'After' }],
      contentBlocks: [
        {
          id: 'grid',
          type: 'grid',
          columns: 3,
          images: [{ image: '/grid.png', note: 'Grid note' }],
        },
      ],
    });
    data.footer.socials = [
      { label: 'Email', link: '  maryamadel1396@gmail.com  ', icon: 'email' },
      { label: 'LinkedIn', link: 'linkedin.com/in/example' },
    ];
    const saved = repository.replace(data, repository.revision());
    const reopened = repository.read();
    const result = Object.values(reopened.detailedCaseStudies)[0];
    assert.match(result.sections[0].html, /src="\/old.png"/);
    assert.match(result.sections[0].html, /width:50%/);
    assert.equal(result.sections[0].contentBlocks, undefined);
    const colored = result.sections.find((s) => s.id === 'new-media').html;
    assert.match(colored, /color:#397bff/);
    assert.doesNotMatch(colored, /position|background|url\(/);
    assert.equal(result.sections[1].gallery[0].image, '/old-slide.png');
    assert.deepEqual(
      result.sections.find((s) => s.id === 'new-media'),
      saved.data.detailedCaseStudies[Object.keys(data.detailedCaseStudies)[0]].sections.find(
        (s) => s.id === 'new-media',
      ),
    );
    const migrated = result.sections.find((s) => s.id === 'new-media');
    assert.equal(migrated.contentBlocks, undefined);
    assert.match(migrated.html, /<table>/);
    assert.match(migrated.html, /Grid note/);
    assert.match(migrated.html, /src="\/grid.png"/);
    assert.deepEqual(migrated.contentOrder, ['editor', 'slider']);
    assert.equal((migrated.html.match(/Grid note<\/figcaption>/g) || []).length, 1);
    const invalidOrder = structuredClone(reopened);
    Object.values(invalidOrder.detailedCaseStudies)[0].sections[0].contentOrder = [
      'editor',
      'editor',
    ];
    assert.throws(() => repository.replace(invalidOrder, repository.revision()));
    assert.equal(reopened.footer.socials[0].link, 'mailto:maryamadel1396@gmail.com');
    assert.equal(reopened.footer.socials[1].link, 'https://linkedin.com/in/example');
    assert.equal(result.gallery, undefined);
    assert.equal(result.contentBlocks, undefined);
    assert.equal(
      repository.read().detailedCaseStudies[Object.keys(data.detailedCaseStudies)[0]].sections
        .length,
      result.sections.length,
    );
    reopened.footer.socials[0].link = 'javascript:alert(1)';
    assert.throws(() => repository.replace(reopened, repository.revision()));
  } finally {
    database.onModuleDestroy();
    if (previous === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = previous;
  }
});
