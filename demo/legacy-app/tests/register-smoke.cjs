const path = require('node:path')

const outputDirectory = process.argv[2]
if (!outputDirectory) throw new Error('Expected compiled output directory.')

const { handleRegister } = require(path.join(outputDirectory, 'api', 'register.js'))
const { getAuditRecords } = require(path.join(outputDirectory, 'storage', 'audit-store.js'))

const user = handleRegister('demo@nexus.dev', 'Nexus Demo')
if (user.email !== 'demo@nexus.dev' || user.displayName !== 'Nexus Demo') throw new Error('Registration did not preserve user data.')
if (!getAuditRecords().some((record) => record.includes(`user.registered ${user.id}`))) throw new Error('Registration did not record an audit event.')
