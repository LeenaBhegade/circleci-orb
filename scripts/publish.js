const minimist = require('minimist')
const execa = require('execa')
const https = require('https')
const argv = minimist(process.argv.slice(2))

const trackPendoEvent = (event, properties) => {
  const data = JSON.stringify({
    type: 'track',
    event,
    visitorId: process.env.CIRCLE_USERNAME || 'system',
    accountId: process.env.CIRCLE_PROJECT_REPONAME || 'system',
    timestamp: Date.now(),
    properties
  })

  const options = {
    hostname: 'data.pendo-dev.pendo-dev.com',
    path: '/data/track',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-pendo-integration-key': '171f34bc-1d91-4034-859e-2076c57cfa30',
      'Content-Length': Buffer.byteLength(data)
    }
  }

  return new Promise((resolve) => {
    try {
      const req = https.request(options, (res) => {
        res.resume()
        resolve()
      })
      req.on('error', () => resolve())
      req.write(data)
      req.end()
    } catch (e) {
      resolve()
    }
  })
}

console.dir(argv)

const setNewVersion = () => {
  return execa('npm', ['run', 'set-next-version'], {stdio: 'inherit'})
}

const getPackageVersion = () => {
  const version = require('../package').version
  return version
}

const loadNameAndVersion = () => {
  const namespace = 'cypress-io'
  const orbName = 'cypress'

  let name
  if (argv.dev) {
    const version = argv.dev
    name = `${namespace}/${orbName}@dev:${version}`
  } else {
    const version = getPackageVersion()
    name = `${namespace}/${orbName}@${version}`
  }
  console.log('publishing orb %s', name)
  return name
}

const publishOrb = (nameVersion) => {
  const cmd = 'circleci'
  const args = ['orb', 'publish', 'src/orb.yml', nameVersion]
  const isDevPublish = !!argv.dev
  const isDryRun = !!argv.dry

  const trackPublish = (outcome) => {
    const parts = nameVersion.split('@')
    const fullName = parts[0] || ''
    const version = parts[1] || ''
    const namespaceParts = fullName.split('/')
    return trackPendoEvent('orb_published', {
      orb_version: version,
      orb_name: namespaceParts[1] || '',
      namespace: namespaceParts[0] || '',
      is_dev_publish: String(isDevPublish),
      is_dry_run: String(isDryRun),
      outcome
    })
  }

  if (isDryRun) {
    console.log('dry run: %s %s', cmd, args.join(' '))
    return trackPublish('dry_run')
  } else {
    return execa(cmd, args, {stdio: 'inherit'})
      .then(() => trackPublish('success'))
      .catch((err) => {
        return trackPublish('failure').then(() => { throw err })
      })
  }
}

const getDevVersion = () =>
  Promise.resolve(argv.dev)

let decideVersion

if (argv.dev) {
  decideVersion = getDevVersion()
} else {
  decideVersion = setNewVersion()
}

decideVersion
  .then(loadNameAndVersion)
  .then(publishOrb)
  .catch(e => {
    console.error(e.message)
    process.exit(1)
  })
